import {
  collection,
  doc,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  where,
  serverTimestamp,
  arrayUnion,
  arrayRemove,
  writeBatch,
  runTransaction,
  deleteField,
  FieldPath,
} from 'firebase/firestore';
import * as ImageManipulator from 'expo-image-manipulator';
import { ref as storageRef, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { httpsCallable } from 'firebase/functions';
import { db, storage, functions } from '../firebase';
import { applyEmi, applyMissed, monthsFor, emiFor } from '../utils/loan';
import { statusAfterSale } from '../utils/cropSales';

// ---------- helpers ----------
const toMillis = (t) => (t?.toMillis ? t.toMillis() : typeof t === 'number' ? t : 0);
const mapDocs = (snap) =>
  snap.docs
    .map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }))
    .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));

const listen = (q, cb) =>
  onSnapshot(
    q,
    (snap) => cb(mapDocs(snap)),
    (err) => {
      console.warn('Firestore listen error', err);
      cb([]);
    }
  );

const listenDoc = (ref, cb) =>
  onSnapshot(
    ref,
    (s) => cb(s.exists() ? { id: s.id, ...s.data({ serverTimestamps: 'estimate' }) } : false),
    (err) => {
      console.warn('Firestore doc error', err);
      cb(false);
    }
  );

// One entry in an expense's audit trail
const hist = (action, by, note) => ({
  action,
  by: by.id,
  byName: by.name,
  role: by.role,
  at: Date.now(),
  ...(note ? { note } : {}),
});

// ---------- admin bootstrap (only ONE admin allowed) ----------
export async function adminExists() {
  const s = await getDoc(doc(db, 'meta', 'admin'));
  return s.exists();
}

export async function bootstrapAdmin(uid, { name, email, phone }) {
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'meta', 'admin');
    const s = await tx.get(ref);
    if (s.exists()) throw new Error('An admin already exists. Only one admin is allowed.');
    tx.set(ref, { uid, createdAt: serverTimestamp() });
    tx.set(doc(db, 'users', uid), {
      name,
      email,
      phone: phone || '',
      role: 'admin',
      status: 'approved',
      createdAt: serverTimestamp(),
    });
  });
}

// ---------- users ----------
export function createUserProfile(uid, { name, email, phone, role }) {
  return setDoc(doc(db, 'users', uid), {
    name,
    email,
    phone: phone || '',
    role, // 'supervisor' | 'user'
    status: 'pending', // admin must approve before login works
    createdAt: serverTimestamp(),
  });
}

export const watchUsers = (cb) => listen(collection(db, 'users'), cb);

export const setUserStatus = (uid, status) =>
  updateDoc(doc(db, 'users', uid), { status, statusUpdatedAt: serverTimestamp() });

// Admin: switch Investments (share market + gold) on or off for a person
export const setInvestAccess = (uid, on) => updateDoc(doc(db, 'users', uid), { investAccess: !!on, statusUpdatedAt: serverTimestamp() });

// Admin: which users a supervisor may raise expense requests for
export const setSupervisorUsers = (supervisorId, users) =>
  updateDoc(doc(db, 'users', supervisorId), {
    managedUsers: users.map((u) => u.id),
    managedUserNames: Object.fromEntries(users.map((u) => [u.id, u.name])),
    statusUpdatedAt: serverTimestamp(),
  });

export const setMyLanguage = (uid, language) => updateDoc(doc(db, 'users', uid), { language });
export const updateMyProfile = (uid, { name, phone, upiId }) => updateDoc(doc(db, 'users', uid), { name, phone, upiId: (upiId || '').trim() });

// ---------- calling: admin's contact for everyone ----------
export const publishAdminContact = (admin) =>
  setDoc(doc(db, 'meta', 'adminContact'), { uid: admin.id, name: admin.name || 'Admin', phone: (admin.phone || '').trim(), updatedAt: serverTimestamp() });
export const watchAdminContact = (cb) => listenDoc(doc(db, 'meta', 'adminContact'), cb);

// ---------- vendors (admin onboards) ----------
export const watchVendors = (cb) => listen(collection(db, 'vendors'), cb);
export const watchVendor = (id, cb) => listenDoc(doc(db, 'vendors', id), cb);

export function saveVendor(id, data, admin) {
  const payload = { ...data, updatedAt: serverTimestamp() };
  if (id) return updateDoc(doc(db, 'vendors', id), payload);
  return addDoc(collection(db, 'vendors'), { ...payload, createdBy: admin.id, createdAt: serverTimestamp() });
}

// ---------- expenses ----------
// Line items and the crops / farms they belong to
const itemFields = (d) => {
  const crops = d.crops || (d.crop ? [d.crop] : []);
  return {
    items: d.items || [],
    cropIds: crops.map((c) => c.id),
    cropId: crops[0] ? crops[0].id : null,
    cropName: crops.length ? crops.map((c) => c.cropName).join(', ') : null,
    farmIds: [...new Set(crops.map((c) => c.farmId))],
    farmId: crops[0] ? crops[0].farmId : null,
    farmName: crops.length ? [...new Set(crops.map((c) => `${c.farmName} (${c.farmCode})`))].join(', ') : null,
  };
};

// Expense type details shared by every way of creating an expense
const typeFields = (d) => ({
  subType: d.subType || null, // child: education/hospital/games/purchase · farm: fertilizer/labour/… or a custom type id
  subTypeLabel: d.subTypeLabel || null,
  childId: d.category === 'child' ? d.childId || null : null,
  childName: d.category === 'child' ? (d.childName || '').trim() : '',
  fertilizerId: d.category === 'farm' && d.subType === 'fertilizer' ? d.fertilizerId || null : null,
  fertilizerName: d.category === 'farm' && d.subType === 'fertilizer' ? d.fertilizerName || null : null,
  // Personal expenses can name the person (Dropdown lists → Persons)
  personId: d.category === 'personal' ? d.personId || null : null,
  personName: d.category === 'personal' ? (d.personName || '').trim() : '',
});

// ---------- duplicate expense check ----------
// One small "key" document per live expense: same expense type + date + amount + vendor = same key.
// Everyone can look a key up (not list them), so a duplicate is caught across admin, supervisors and users.
// Creating an expense writes its key in the same batch; the rules refuse a key that already exists.
const vendorKey = (vendorId, vendorName) =>
  vendorId ? `v-${vendorId}` : `n-${String(vendorName || 'none').toLowerCase().replace(/[^a-z0-9]+/g, '') || 'none'}`;

export function expenseKeyId(e) {
  const paise = Math.round(Number(e.amount) * 100);
  if (!(paise > 0) || !e.expenseDate || !e.category) return null; // "amount as per bill" isn't checked
  return `${e.category}_${e.expenseDate}_${paise}_${vendorKey(e.vendorId, e.vendorName)}`.slice(0, 900);
}

const keyDoc = (keyId, expenseId, e, profile) => ({
  expenseId,
  title: (e.title || '').slice(0, 120),
  amount: Number(e.amount),
  expenseDate: e.expenseDate,
  category: e.category,
  vendorName: e.vendorName || '',
  requestedByName: e.requestedByName || '',
  by: profile.id,
  byName: profile.name,
  at: Date.now(),
});

const LIVE = (x) => !['rejected', 'cancelled'].includes(x.status);

class DuplicateExpenseError extends Error {
  constructor(found) {
    const who = found.requestedByName || found.byName;
    super(
      `An expense with the same type, date, amount and vendor already exists` +
        (found.title ? `:\n\n"${found.title}" · ₹${Number(found.amount).toLocaleString('en-IN')} on ${found.expenseDate}${found.vendorName ? ' · ' + found.vendorName : ''}${who ? ` · by ${who}` : ''}` : '.') +
        '\n\nIt was not created.'
    );
    this.duplicate = true;
    this.found = found;
  }
}
export const isDuplicateError = (e) => !!(e && e.duplicate);

// Throws DuplicateExpenseError if the expense already exists. selfId: the expense being edited.
export async function assertNoDuplicate(e, profile, selfId) {
  const keyId = expenseKeyId(e);
  if (!keyId) return null;
  const snap = await getDoc(doc(db, 'expenseKeys', keyId));
  if (snap.exists() && snap.data().expenseId !== selfId) throw new DuplicateExpenseError(snap.data());
  // The admin can see every expense, so expenses saved before keys existed are checked too
  if (profile.role === 'admin') {
    const same = await getDocs(query(collection(db, 'expenses'), where('expenseDate', '==', e.expenseDate)));
    const hit = same.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .find((x) => x.id !== selfId && LIVE(x) && expenseKeyId(x) === keyId);
    if (hit) throw new DuplicateExpenseError({ ...hit, byName: hit.requestedByName });
  }
  return keyId;
}

// The key of a rejected / cancelled / deleted / changed expense is freed (best effort)
async function releaseKey(e, keyId = expenseKeyId(e)) {
  if (!keyId) return;
  try {
    const snap = await getDoc(doc(db, 'expenseKeys', keyId));
    if (snap.exists() && snap.data().expenseId === e.id) await deleteDoc(snap.ref);
  } catch (err) {
    console.warn('Could not free expense key', err);
  }
}

// After an expense's type / date / amount / vendor changed: move its key (best effort)
async function moveKey(before, after, profile) {
  const oldId = expenseKeyId(before);
  const newId = expenseKeyId(after);
  if (oldId === newId) return;
  if (newId)
    await setDoc(doc(db, 'expenseKeys', newId), keyDoc(newId, before.id, after, profile)).catch((err) => console.warn('Could not save expense key', err));
  await releaseKey(before, oldId);
}

// Denied batch because the key already exists → explain it as a duplicate
async function commitWithKey(batch, keyId) {
  try {
    await batch.commit();
  } catch (err) {
    if (keyId && err.code === 'permission-denied') {
      const snap = await getDoc(doc(db, 'expenseKeys', keyId)).catch(() => null);
      if (snap && snap.exists()) throw new DuplicateExpenseError(snap.data());
    }
    throw err;
  }
}

// Admin, once: write keys for expenses saved before the duplicate check existed
export async function backfillExpenseKeys(expenses, admin) {
  const live = expenses.filter((e) => LIVE(e) && expenseKeyId(e));
  const seen = new Set();
  let written = 0;
  for (let i = 0; i < live.length; i += 400) {
    const batch = writeBatch(db);
    live.slice(i, i + 400).forEach((e) => {
      const k = expenseKeyId(e);
      if (seen.has(k)) return; // older duplicates: keep the first one
      seen.add(k);
      batch.set(doc(db, 'expenseKeys', k), keyDoc(k, e.id, e, admin), { merge: true });
      written += 1;
    });
    await batch.commit();
  }
  return written;
}

export function watchExpenses(profile, cb) {
  const col = collection(db, 'expenses');
  if (profile.role === 'admin') return listen(col, cb);
  if (profile.role === 'supervisor') {
    // assigned to me + my own requests + requests I raised for users, merged
    const parts = [null, null, null];
    const emit = () => {
      if (parts.some((p) => !p)) return;
      const m = new Map();
      parts.flat().forEach((e) => m.set(e.id, e));
      cb([...m.values()].sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt)));
    };
    const subs = ['supervisorId', 'requestedBy', 'raisedBy'].map((field, i) =>
      listen(query(col, where(field, '==', profile.id)), (x) => {
        parts[i] = x;
        emit();
      })
    );
    return () => subs.forEach((u) => u());
  }
  return listen(query(col, where('requestedBy', '==', profile.id)), cb);
}

export const watchExpense = (id, cb) => listenDoc(doc(db, 'expenses', id), cb);

export async function createExpense(profile, d) {
  const data = {
    title: d.title.trim(),
    description: (d.description || '').trim(),
    category: d.category,
    ...typeFields(d),
    eventId: d.event ? d.event.id : null,
    eventName: d.event ? d.event.name : null,
    eventViewers: d.event ? d.event.expenseViewers || [] : [],
    ...itemFields(d),
    amount: Number(d.amount),
    amountPending: !(Number(d.amount) > 0),
    expenseDate: d.expenseDate,
    vendorId: d.vendor ? d.vendor.id : null,
    vendorName: d.vendor ? d.vendor.name : 'No vendor',
    // Supervisor may raise a request on behalf of a user: it belongs to the user, raisedBy records the supervisor
    requestedBy: d.forUser ? d.forUser.id : profile.id,
    requestedByName: d.forUser ? d.forUser.name : profile.name,
    raisedBy: d.forUser ? profile.id : null,
    raisedByName: d.forUser ? profile.name : null,
    status: 'pending',
    supervisorId: null,
    supervisorName: null,
    bills: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    history: [hist(d.forUser ? `Request raised by ${profile.name} on behalf of ${d.forUser.name}` : 'Request created', profile)],
  };
  // A user paid it from their own pocket: approval and payment work as usual; the payment repays the user
  if (d.userPaid && profile.role === 'user' && Number(d.userPaid.amount) > 0) {
    data.userPaid = { amount: Number(d.userPaid.amount), mode: d.userPaid.mode || 'Cash', date: d.userPaid.date || d.expenseDate, by: profile.id, byName: profile.name };
    data.history.push(hist(`Already paid by ${profile.name} (${data.userPaid.mode}, ${money0(data.userPaid.amount)}) · to be repaid to them`, profile));
  }
  // Supervisor already paid: it goes straight to "Paid · admin to review"
  if (d.paid && profile.role === 'supervisor') {
    Object.assign(data, {
      status: 'review',
      supervisorId: profile.id,
      supervisorName: profile.name,
      paidAmount: Number(d.paid.amount),
      paymentMode: d.paid.mode,
      paymentRef: (d.paid.ref || '').trim(),
      paidOn: d.paid.date || d.expenseDate,
      processedAt: serverTimestamp(),
    });
    data.history.push(hist(`Already paid by ${profile.name} (${d.paid.mode}) · waiting for admin review`, profile));
  }
  const keyId = await assertNoDuplicate(data, profile);
  const ref = doc(collection(db, 'expenses'));
  const batch = writeBatch(db);
  batch.set(ref, data);
  if (keyId) batch.set(doc(db, 'expenseKeys', keyId), keyDoc(keyId, ref.id, data, profile));
  await commitWithKey(batch, keyId);
  return ref;
}

// ---------- bills (photos / PDFs in Firebase Storage) ----------
// React Native needs XHR to turn a local file URI into a Blob reliably
function uriToBlob(uri) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.onload = () => resolve(xhr.response);
    xhr.onerror = () => reject(new Error('Could not read the selected file.'));
    xhr.responseType = 'blob';
    xhr.open('GET', uri, true);
    xhr.send(null);
  });
}

// file: { uri, name, mimeType }
// Photos are saved in Firebase Storage. If Storage isn't available (not enabled, Spark plan,
// rules not published) the photo is compressed and kept in Firestore (billImages) instead.
async function saveInlineImage(expenseId, id, file, by) {
  const out = await ImageManipulator.manipulateAsync(file.uri, [{ resize: { width: 1200 } }], {
    compress: 0.5,
    format: ImageManipulator.SaveFormat.JPEG,
    base64: true,
  });
  let data = out.base64;
  if (data.length > 850000) {
    const small = await ImageManipulator.manipulateAsync(file.uri, [{ resize: { width: 800 } }], { compress: 0.35, format: ImageManipulator.SaveFormat.JPEG, base64: true });
    data = small.base64;
  }
  if (data.length > 950000) throw new Error('The photo is too large to save. Try a smaller photo.');
  await setDoc(doc(db, 'billImages', id), { expenseId, data: 'data:image/jpeg;base64,' + data, createdBy: by.id, at: Date.now() });
}

export async function uploadBill(expenseId, file, by) {
  const contentType = file.mimeType || (file.name?.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
  const ext = contentType === 'application/pdf' ? 'pdf' : contentType.split('/')[1] || 'jpg';
  const id = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `bills/${expenseId}/${id}.${ext}`;
  let url = null;
  let inline = false;
  try {
    const blob = await uriToBlob(file.uri);
    try {
      await uploadBytes(storageRef(storage, path), blob, { contentType });
    } finally {
      if (blob.close) blob.close();
    }
    url = await getDownloadURL(storageRef(storage, path));
  } catch (err) {
    if (contentType === 'application/pdf')
      throw new Error(`PDF upload needs Firebase Storage (${err.code || err.message}). Take a photo of the bill instead, or enable Storage in Firebase.`);
    await saveInlineImage(expenseId, id, file, by); // Storage unavailable → keep a compressed copy in Firestore
    inline = true;
  }
  const bill = {
    id,
    url,
    path: inline ? null : path,
    inline,
    name: file.name || `bill.${ext}`,
    contentType,
    type: contentType === 'application/pdf' ? 'pdf' : 'image',
    uploadedBy: by.id,
    uploadedByName: by.name,
    role: by.role,
    at: Date.now(),
  };
  await updateDoc(doc(db, 'expenses', expenseId), { bills: arrayUnion(bill), updatedAt: serverTimestamp() });
  return bill;
}

// Admin only
export async function removeBill(expenseId, bill) {
  await updateDoc(doc(db, 'expenses', expenseId), { bills: arrayRemove(bill), updatedAt: serverTimestamp() });
  if (bill.inline) await deleteDoc(doc(db, 'billImages', bill.id)).catch(() => {});
  if (bill.path) await deleteObject(storageRef(storage, bill.path)).catch(() => {});
}

// Photo kept in Firestore when Storage was unavailable
export async function getInlineBill(id) {
  const snap = await getDoc(doc(db, 'billImages', id));
  return snap.exists() ? snap.data().data : null;
}

// fundingMode: 'prefund' = supervisor pays from the advance the admin already gave
//              'postfund' = supervisor pays first, admin reimburses later (Settlements)
export const approveExpense = (id, admin, sup, note, fundingMode = 'postfund') =>
  updateDoc(doc(db, 'expenses', id), {
    status: 'approved',
    supervisorId: sup.id,
    supervisorName: sup.name,
    fundingMode,
    adminNote: note || '',
    approvedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    history: arrayUnion(
      hist(`Approved & assigned to ${sup.name} · ${fundingMode === 'prefund' ? 'pre-funded from advance' : 'reimburse after payment'}`, admin, note)
    ),
  });

// Admin approves and pays the vendor personally: no supervisor or settlement needed
export const adminProcessExpense = (id, admin, { paidAmount, paymentMode, paymentRef, note }) =>
  updateDoc(doc(db, 'expenses', id), {
    status: 'paid',
    processedBy: 'admin',
    fundingMode: 'admin',
    paidAmount: Number(paidAmount),
    paymentMode,
    paymentRef: paymentRef || '',
    adminNote: note || '',
    approvedAt: serverTimestamp(),
    processedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    history: arrayUnion(hist(`Approved & paid by admin (${paymentMode})`, admin, note)),
  });

// Admin reviews an expense the supervisor already paid.
//   how 'later'   → Paid · To Settle (reimburse later from Settlements)
//   how 'advance' → Settled now, deducted from the supervisor's advance (same batch)
export async function reviewPaidExpense(e, admin, how, note) {
  const ref = doc(db, 'expenses', e.id);
  if (how !== 'advance') {
    return updateDoc(ref, {
      status: 'processed',
      fundingMode: 'postfund',
      reviewedAt: serverTimestamp(),
      adminNote: note || '',
      updatedAt: serverTimestamp(),
      history: arrayUnion(hist('Reviewed by admin · settle later', admin, note)),
    });
  }
  const batch = writeBatch(db);
  batch.update(ref, {
    status: 'settled',
    fundingMode: 'prefund',
    reviewedAt: serverTimestamp(),
    settledAt: serverTimestamp(),
    adminNote: note || '',
    updatedAt: serverTimestamp(),
    history: arrayUnion(hist(`Reviewed by admin · settled from ${e.supervisorName}'s advance`, admin, note)),
  });
  batch.set(doc(db, 'fundTxns', `exp_${e.id}`), {
    type: 'spend',
    amount: Number(e.paidAmount),
    supervisorId: e.supervisorId,
    supervisorName: e.supervisorName,
    expenseId: e.id,
    note: note || 'Reviewed by admin',
    mode: e.paymentMode || '',
    by: admin.id,
    byName: admin.name,
    at: Date.now(),
    createdAt: serverTimestamp(),
  });
  return batch.commit();
}

// Admin asks the requester for more details; request goes back to them
export const requestExpenseInfo = (id, admin, question) =>
  updateDoc(doc(db, 'expenses', id), {
    status: 'info_requested',
    adminQuery: question.trim(),
    adminQueryBy: admin.name,
    adminQueryAt: Date.now(),
    updatedAt: serverTimestamp(),
    history: arrayUnion(hist('More information requested', admin, question.trim())),
  });

// Requester answers (optionally correcting title / amount / details) and sends it back to the admin
export async function resubmitExpense(id, user, { reply, title, amount, description }, before) {
  await updateDoc(doc(db, 'expenses', id), {
    status: 'pending',
    infoReply: reply.trim(),
    title: title.trim(),
    amount: Number(amount),
    description: (description || '').trim(),
    updatedAt: serverTimestamp(),
    history: arrayUnion(hist('Information provided & resubmitted', user, reply.trim())),
  });
  if (before) await moveKey(before, { ...before, title, amount: Number(amount) }, user);
}

// e: the expense (or just its id)
export async function rejectExpense(e, admin, note) {
  const id = typeof e === 'string' ? e : e.id;
  await updateDoc(doc(db, 'expenses', id), {
    status: 'rejected',
    adminNote: note || '',
    updatedAt: serverTimestamp(),
    history: arrayUnion(hist('Rejected', admin, note)),
  });
  if (typeof e !== 'string') await releaseKey(e);
}

export async function cancelExpense(e, user) {
  const id = typeof e === 'string' ? e : e.id;
  await updateDoc(doc(db, 'expenses', id), {
    status: 'cancelled',
    updatedAt: serverTimestamp(),
    history: arrayUnion(hist('Cancelled by requester', user)),
  });
  if (typeof e !== 'string') await releaseKey(e);
}

export const startProcessing = (id, sup, note) =>
  updateDoc(doc(db, 'expenses', id), {
    status: 'processing',
    updatedAt: serverTimestamp(),
    history: arrayUnion(hist('Processing started', sup, note)),
  });

// Supervisor paid the vendor.
//  - post-fund: status → processed (admin settles later)
//  - pre-fund : status → settled, and the amount is deducted from the supervisor's advance (same batch)
export async function markProcessed(id, sup, { paidAmount, paymentMode, paymentRef, note }, fundingMode) {
  const common = {
    paidAmount: Number(paidAmount),
    paymentMode,
    paymentRef: paymentRef || '',
    processedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (fundingMode !== 'prefund') {
    return updateDoc(doc(db, 'expenses', id), {
      ...common,
      status: 'processed',
      history: arrayUnion(hist(`Paid vendor ${paymentMode}`, sup, note)),
    });
  }
  const batch = writeBatch(db);
  batch.update(doc(db, 'expenses', id), {
    ...common,
    status: 'settled',
    settledAt: serverTimestamp(),
    history: arrayUnion(hist(`Paid vendor ${paymentMode} from advance fund`, sup, note)),
  });
  batch.set(doc(db, 'fundTxns', `exp_${id}`), {
    type: 'spend',
    amount: Number(paidAmount),
    supervisorId: sup.id,
    supervisorName: sup.name,
    expenseId: id,
    note: note || '',
    mode: paymentMode,
    by: sup.id,
    byName: sup.name,
    at: Date.now(),
    createdAt: serverTimestamp(),
  });
  return batch.commit();
}

// ---------- supervisor funds (advance money given by admin) ----------
export function watchFundTxns(profile, cb) {
  const col = collection(db, 'fundTxns');
  if (profile.role === 'admin') return listen(col, cb);
  return listen(query(col, where('supervisorId', '==', profile.id)), cb);
}

// type: 'advance' (admin gives money) | 'return' (supervisor gives unused money back)
export const addFundTxn = (admin, sup, { type, amount, mode, ref, note }) =>
  addDoc(collection(db, 'fundTxns'), {
    type,
    amount: Number(amount),
    supervisorId: sup.id,
    supervisorName: sup.name,
    mode: mode || '',
    ref: (ref || '').trim(),
    note: (note || '').trim(),
    by: admin.id,
    byName: admin.name,
    at: Date.now(),
    createdAt: serverTimestamp(),
  });

export const deleteFundTxn = (id) => deleteDoc(doc(db, 'fundTxns', id));

// ---------- email verification code (Cloud Functions) ----------
export const sendEmailOtp = () => httpsCallable(functions, 'sendEmailOtp')().then((r) => r.data);
export const verifyEmailOtp = (code) => httpsCallable(functions, 'verifyEmailOtp')({ code }).then((r) => r.data);

// ---------- forgot password (works while logged out) ----------
export const requestPasswordResetOtp = (email) => httpsCallable(functions, 'requestPasswordResetOtp')({ email }).then((r) => r.data);
export const resetPasswordWithOtp = (email, code, newPassword) =>
  httpsCallable(functions, 'resetPasswordWithOtp')({ email, code, newPassword }).then((r) => r.data);

// ---------- WhatsApp (handled by Cloud Functions) ----------
// Sign in with an emailed code
export const requestLoginOtp = (email) => httpsCallable(functions, 'requestLoginOtp')({ email }).then((r) => r.data);
export const loginWithOtp = (email, code) => httpsCallable(functions, 'loginWithOtp')({ email, code }).then((r) => r.data);
export const resendWhatsApp = (expenseId) => httpsCallable(functions, 'resendVendorWhatsApp')({ expenseId });

// Bills vendors sent on WhatsApp that couldn't be matched to an order automatically
export const watchInbox = (cb) => listen(query(collection(db, 'whatsappInbox'), where('status', '==', 'unassigned')), cb);

// expenseId = null → discard
export const resolveInboxBill = (inboxId, expenseId) =>
  httpsCallable(functions, 'resolveInboxBill')({ inboxId, expenseId: expenseId || null });

// ---------- farms (admin registers) ----------
export const watchFarms = (cb) => listen(collection(db, 'farms'), cb);

// Farm ID is the document ID, so it is guaranteed unique.
export async function createFarm(admin, f) {
  const code = f.farmCode.trim().toUpperCase();
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'farms', code);
    if ((await tx.get(ref)).exists()) throw new Error(`Farm ID "${code}" already exists. Use a different ID.`);
    tx.set(ref, {
      farmCode: code,
      name: f.name.trim(),
      size: Number(f.size),
      unit: f.unit,
      location: (f.location || '').trim(),
      notes: (f.notes || '').trim(),
      active: f.active,
      createdBy: admin.id,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
  return code;
}

export const updateFarm = (id, f) =>
  updateDoc(doc(db, 'farms', id), {
    name: f.name.trim(),
    size: Number(f.size),
    unit: f.unit,
    location: (f.location || '').trim(),
    notes: (f.notes || '').trim(),
    active: f.active,
    updatedAt: serverTimestamp(),
  });

// ---------- crops (user / supervisor / admin register) ----------
export const watchCrops = (cb) => listen(collection(db, 'crops'), cb);

// Only one growing crop per farm: the farm must be harvested (or the crop cancelled) before the next one
export async function createCrop(profile, farm, c) {
  const growing = await getDocs(query(collection(db, 'crops'), where('farmId', '==', farm.id), where('status', '==', 'active')));
  if (!growing.empty) {
    const g = growing.docs[0].data();
    throw new Error(`${farm.name} already has a growing crop (${g.cropName}). Harvest or cancel it before registering a new crop.`);
  }
  return addDoc(collection(db, 'crops'), {
    farmId: farm.id,
    farmName: farm.name,
    farmCode: farm.farmCode,
    unit: farm.unit,
    cropName: c.cropName.trim(),
    variety: (c.variety || '').trim(),
    area: c.area ? Number(c.area) : null,
    startDate: c.startDate,
    durationDays: Number(c.durationDays),
    expectedEndDate: c.expectedEndDate,
    notes: (c.notes || '').trim(),
    status: 'active',
    harvestedOn: null,
    createdBy: profile.id,
    createdByName: profile.name,
    createdByRole: profile.role,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export const updateCrop = (id, profile, c) =>
  updateDoc(doc(db, 'crops', id), {
    cropName: c.cropName.trim(),
    variety: (c.variety || '').trim(),
    area: c.area ? Number(c.area) : null,
    startDate: c.startDate,
    durationDays: Number(c.durationDays),
    expectedEndDate: c.expectedEndDate,
    notes: (c.notes || '').trim(),
    updatedBy: profile.id,
    updatedByName: profile.name,
    updatedAt: serverTimestamp(),
  });

// ---------- harvest & sales ----------
// Harvested crops wait in "Sell Awaiting" until they are sold (by the admin, a supervisor or a user)
const saleEntry = (profile, s) => ({
  id: `sale_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
  date: s.date,
  qty: Number(s.qty) > 0 ? Number(s.qty) : null,
  unit: s.unit || '',
  rate: Number(s.rate) > 0 ? Number(s.rate) : null,
  amount: Number(s.amount),
  buyer: (s.buyer || '').trim(),
  note: (s.note || '').trim(),
  final: !!s.final,
  by: profile.id,
  byName: profile.name,
  role: profile.role,
  at: Date.now(),
});

// Mark harvested with the quantity → Sell Awaiting. Optionally record the first sale at the same time.
export async function harvestCrop(crop, profile, { harvestedOn, qty, unit, sale }) {
  const entry = sale ? saleEntry(profile, sale) : null;
  const status = entry ? statusAfterSale({ harvestQty: Number(qty), sales: [] }, entry) : 'sell_awaiting';
  await updateDoc(doc(db, 'crops', crop.id), {
    status,
    harvestedOn,
    harvestQty: Number(qty) > 0 ? Number(qty) : null,
    harvestUnit: unit || '',
    sales: entry ? [entry] : [],
    ...(status === 'sold' ? { soldOn: entry.date } : {}),
    updatedBy: profile.id,
    updatedByName: profile.name,
    updatedAt: serverTimestamp(),
  });
  if (entry) await saleToReceived(crop, profile, entry, true);
}

// Sell (part of) a crop that is waiting to be sold: rate and final amount. Also adds it to Received Funds.
export async function addCropSale(crop, profile, sale) {
  const entry = saleEntry(profile, sale);
  const status = statusAfterSale(crop, entry);
  await updateDoc(doc(db, 'crops', crop.id), {
    sales: arrayUnion(entry),
    status,
    ...(status === 'sold' ? { soldOn: entry.date } : {}),
    updatedBy: profile.id,
    updatedByName: profile.name,
    updatedAt: serverTimestamp(),
  });
  await saleToReceived(crop, profile, entry, true);
  return status;
}

export async function removeCropSale(crop, sale, profile) {
  await updateDoc(doc(db, 'crops', crop.id), {
    sales: arrayRemove(sale),
    status: 'sell_awaiting', // something is unsold again
    soldOn: null,
    ...(profile ? { updatedBy: profile.id, updatedByName: profile.name } : {}),
    updatedAt: serverTimestamp(),
  });
  await deleteDoc(doc(db, 'moneyEntries', `sale_${sale.id}`)).catch(() => {});
}

// Mark the whole crop sold (e.g. leftover stock written off) or open it for sale again
export const setCropSold = (crop, profile, sold) =>
  updateDoc(doc(db, 'crops', crop.id), {
    status: sold ? 'sold' : 'sell_awaiting',
    soldOn: sold ? new Date().toISOString().slice(0, 10) : null,
    updatedBy: profile.id,
    updatedByName: profile.name,
    updatedAt: serverTimestamp(),
  });

// A crop sale is money received: add it to Received Funds automatically
// strict: let the caller see the error (the sale itself is already saved)
const saleToReceived = (crop, profile, s, strict) =>
  setAutoReceived(profile, `sale_${s.id}`, {
    amount: s.amount,
    date: s.date,
    party: `${crop.cropName} sale${s.buyer ? ' · ' + s.buyer : ''}`,
    note: [crop.farmName, s.qty ? `${s.qty} ${s.unit || ''}`.trim() : '', s.rate ? `@ ₹${s.rate}${s.unit ? '/' + s.unit : ''}` : '', s.note].filter(Boolean).join(' · '),
    fundType: 'crop',
    fundTypeLabel: 'Crop',
    source: 'crop',
    cropId: crop.id,
    saleId: s.id,
  }).catch((e) => {
    console.warn('Could not add crop sale to received funds', e);
    if (strict) throw new Error(`The sale was saved on the crop, but it could not be added to Received Funds (${e.code || e.message}).`);
  });

export const updateHarvestQty = (crop, profile, qty, unit) =>
  updateDoc(doc(db, 'crops', crop.id), { harvestQty: Number(qty), harvestUnit: unit, updatedBy: profile.id, updatedByName: profile.name, updatedAt: serverTimestamp() });

export const setCropStatus = (id, profile, status, harvestedOn) =>
  updateDoc(doc(db, 'crops', id), {
    status,
    harvestedOn: status === 'harvested' ? harvestedOn : null,
    updatedBy: profile.id,
    updatedByName: profile.name,
    updatedAt: serverTimestamp(),
  });

// ---------- bank transactions (from bank SMS) → admin review → expense ----------
// Doc ID is a hash of the SMS text, so the same SMS is never imported twice
// (even if synced from two phones, or synced and also pasted).
export async function createBankTxn(profile, t, source) {
  const ref = doc(db, 'bankTxns', `b_${t.hash}`);
  try {
    if ((await getDoc(ref)).exists()) return false;
  } catch (e) {
    if (e.code === 'permission-denied') return false; // already imported by someone else
    throw e;
  }
  await setDoc(ref, {
    status: 'pending',
    source, // 'sms' | 'paste'
    amount: t.amount,
    merchant: t.merchant,
    bank: t.bank,
    account: t.account || '',
    mode: t.mode,
    ref: t.ref || '',
    date: t.date,
    smsDate: t.smsDate,
    sender: t.sender || '',
    body: t.body,
    suggested: t.suggested,
    createdBy: profile.id,
    createdByName: profile.name,
    createdByRole: profile.role,
    createdAt: serverTimestamp(),
  });
  return true;
}

export function watchBankTxns(profile, cb) {
  const col = collection(db, 'bankTxns');
  if (profile.role === 'admin') return listen(col, cb);
  return listen(query(col, where('createdBy', '==', profile.id)), cb);
}
export const watchBankTxn = (id, cb) => listenDoc(doc(db, 'bankTxns', id), cb);

// Admin approves (with edits) → expense created in the chosen category, already paid from bank.
export async function approveBankTxn(admin, txn, f) {
  const expRef = doc(collection(db, 'expenses'));
  const at = Date.now();
  const data = {
    title: f.title.trim(),
    description: (f.description || '').trim(),
    category: f.category,
    ...typeFields(f),
    eventId: f.event ? f.event.id : null,
    eventName: f.event ? f.event.name : null,
    eventViewers: f.event ? f.event.expenseViewers || [] : [],
    amount: Number(f.amount),
    expenseDate: f.expenseDate,
    vendorId: f.vendor ? f.vendor.id : null,
    vendorName: f.vendor ? f.vendor.name : f.merchant.trim() || 'Bank payment',
    requestedBy: txn.createdBy,
    requestedByName: txn.createdByName,
    supervisorId: txn.createdByRole === 'supervisor' ? txn.createdBy : null,
    supervisorName: txn.createdByRole === 'supervisor' ? txn.createdByName : null,
    status: 'paid',
    source: 'bank',
    bankTxnId: txn.id,
    paidAmount: Number(f.amount),
    paymentMode: f.mode || txn.mode,
    paymentRef: txn.ref || '',
    bank: txn.bank,
    bankAccount: txn.account || '',
    bills: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    approvedAt: serverTimestamp(),
    history: [
      { action: `Imported from ${txn.bank} SMS`, by: txn.createdBy, byName: txn.createdByName, role: txn.createdByRole, at: txn.smsDate || at },
      { action: 'Approved by admin (paid from bank)', by: admin.id, byName: admin.name, role: 'admin', at, ...(f.note ? { note: f.note } : {}) },
    ],
  };
  const keyId = await assertNoDuplicate(data, admin);
  const batch = writeBatch(db);
  batch.set(expRef, data);
  if (keyId) batch.set(doc(db, 'expenseKeys', keyId), keyDoc(keyId, expRef.id, data, admin));
  batch.update(doc(db, 'bankTxns', txn.id), {
    status: 'approved',
    expenseId: expRef.id,
    reviewedBy: admin.id,
    reviewedByName: admin.name,
    reviewedAt: serverTimestamp(),
  });
  await commitWithKey(batch, keyId);
  return expRef.id;
}

// Admin / supervisor corrects an expense request
export async function editExpense(e, profile, d) {
  const changes = [];
  if (Number(d.amount) !== Number(e.amount)) changes.push(`amount ${e.amount} → ${d.amount}`);
  if ((d.vendor ? d.vendor.id : null) !== (e.vendorId || null)) changes.push(`vendor → ${d.vendor ? d.vendor.name : 'none'}`);
  if (d.title.trim() !== e.title) changes.push('title');
  if ((d.items || []).length !== (e.items || []).length) changes.push(`${(d.items || []).length} items`);
  const after = { ...e, amount: Number(d.amount), expenseDate: d.expenseDate, vendorId: d.vendor ? d.vendor.id : null, vendorName: d.vendor ? d.vendor.name : 'No vendor', title: d.title.trim() };
  if (expenseKeyId(after) !== expenseKeyId(e)) await assertNoDuplicate(after, profile, e.id);
  await updateDoc(doc(db, 'expenses', e.id), {
    title: d.title.trim(),
    description: (d.description || '').trim(),
    expenseDate: d.expenseDate,
    vendorId: d.vendor ? d.vendor.id : null,
    vendorName: d.vendor ? d.vendor.name : 'No vendor',
    amount: Number(d.amount),
    amountPending: !(Number(d.amount) > 0),
    fertilizerName: d.fertilizerName || null,
    ...itemFields(d),
    editedBy: profile.name,
    editedAt: Date.now(),
    updatedAt: serverTimestamp(),
    history: arrayUnion(hist(`Edited by ${profile.role}${changes.length ? ': ' + changes.join(', ') : ''}`, profile)),
  });
  await moveKey(e, after, profile);
}

// ---------- full edit: everything can change ----------
// Admin edits any expense directly. Requester / supervisor edit directly until the admin approves it;
// after that their change becomes an edit request the admin approves (they can change it until then).
export const DIRECT_EDIT = ['pending', 'info_requested'];
const CHANGE_LABELS = { title: 'Title', description: 'Details', expenseDate: 'Date', vendorName: 'Vendor', amount: 'Amount', type: 'Expense type', eventName: 'Event', items: 'Items' };

function editPatch(e, d) {
  const cat = d.typeChanged ? d.category : e.category;
  const tf = d.typeChanged ? typeFields(d) : {};
  const ev = d.typeChanged ? (cat === 'event' || cat === 'personal' ? d.event || null : null) : undefined;
  const patch = {
    title: d.title.trim(),
    description: (d.description || '').trim(),
    expenseDate: d.expenseDate,
    vendorId: d.vendor ? d.vendor.id || null : null,
    vendorName: d.vendor ? d.vendor.name : 'No vendor',
    amount: Number(d.amount),
    amountPending: !(Number(d.amount) > 0),
    fertilizerName: d.fertilizerName || null,
    ...itemFields(d),
    ...(d.typeChanged ? { category: cat, ...tf } : {}),
    ...(ev !== undefined ? { eventId: ev ? ev.id : null, eventName: ev ? ev.name : null, eventViewers: ev ? ev.expenseViewers || [] : [] } : {}),
  };
  // paid / part paid follow the new amount (when the admin paid it)
  const paid = Number(e.paidAmount || 0);
  if (e.fundingMode === 'admin' || e.processedBy === 'admin') {
    if (e.status === 'paid' && paid > 0 && Number(d.amount) > paid + 0.5 && !e.waivedAmount) patch.status = 'partial';
    if (e.status === 'partial' && Number(d.amount) > 0 && paid >= Number(d.amount) - 0.5) patch.status = 'paid';
  }
  const changes = [];
  if (patch.title !== e.title) changes.push(['title', e.title, patch.title]);
  if (patch.description !== (e.description || '')) changes.push(['description', e.description || '—', patch.description || '—']);
  if (patch.expenseDate !== e.expenseDate) changes.push(['expenseDate', e.expenseDate, patch.expenseDate]);
  if (patch.vendorName !== (e.vendorName || 'No vendor')) changes.push(['vendorName', e.vendorName || 'No vendor', patch.vendorName]);
  if (Number(patch.amount) !== Number(e.amount)) changes.push(['amount', `₹${Number(e.amount).toLocaleString('en-IN')}`, `₹${Number(patch.amount).toLocaleString('en-IN')}`]);
  if (d.typeChanged) changes.push(['type', catLabelPlain(e), catLabelPlain({ ...e, ...patch })]);
  if (ev !== undefined && (ev ? ev.id : null) !== (e.eventId || null)) changes.push(['eventName', e.eventName || '—', ev ? ev.name : '—']);
  if (JSON.stringify((patch.items || []).map((i) => [i.itemName, i.quantity, i.rate, i.amount])) !== JSON.stringify((e.items || []).map((i) => [i.itemName, i.quantity, i.rate, i.amount]))) changes.push(['items', `${(e.items || []).length} lines`, `${(patch.items || []).length} lines`]);
  return { patch, changes: changes.map(([k, a, b]) => ({ field: CHANGE_LABELS[k] || k, from: String(a), to: String(b) })) };
}
const changeText = (changes) => changes.map((c) => `${c.field}: ${c.from} → ${c.to}`).join(' · ');

export async function applyExpenseEdit(e, profile, d, { note } = {}) {
  const { patch, changes } = editPatch(e, d);
  const after = { ...e, ...patch };
  if (expenseKeyId(after) !== expenseKeyId(e)) await assertNoDuplicate(after, profile, e.id);
  await updateDoc(doc(db, 'expenses', e.id), {
    ...patch,
    editedBy: profile.name,
    editedAt: Date.now(),
    updatedAt: serverTimestamp(),
    history: arrayUnion(hist(`${note || `Edited by ${profile.name}`}${changes.length ? ': ' + changeText(changes) : ''}`, profile)),
  });
  await moveKey(e, after, profile).catch(() => {});
  return changes;
}

// requester / supervisor after approval: the change waits for the admin
export async function requestExpenseEdit(e, profile, d) {
  const { changes } = editPatch(e, d);
  if (!changes.length) throw new Error('Nothing was changed.');
  const data = {
    title: d.title,
    description: d.description || '',
    expenseDate: d.expenseDate,
    vendor: d.vendor ? { id: d.vendor.id || null, name: d.vendor.name } : null,
    amount: Number(d.amount),
    items: d.items || [],
    crops: (d.crops || []).map((c) => ({ id: c.id, cropName: c.cropName, farmId: c.farmId, farmName: c.farmName, farmCode: c.farmCode || '' })),
    fertilizerName: d.fertilizerName || null,
    typeChanged: !!d.typeChanged,
    ...(d.typeChanged ? { category: d.category, ...typeFields(d), subType: d.subType || null, event: d.event ? { id: d.event.id, name: d.event.name, expenseViewers: d.event.expenseViewers || [] } : null } : {}),
  };
  await updateDoc(doc(db, 'expenses', e.id), {
    editRequest: { by: profile.id, byName: profile.name, role: profile.role, at: Date.now(), changes, data },
    updatedAt: serverTimestamp(),
    history: arrayUnion(hist(`${e.editRequest ? 'Edit request changed' : 'Edit requested'} by ${profile.name}: ${changeText(changes)}`, profile)),
  });
  return changes;
}
export async function approveExpenseEdit(e, admin) {
  const r = e.editRequest;
  if (!r) return;
  const { patch } = editPatch(e, r.data);
  const after = { ...e, ...patch };
  if (expenseKeyId(after) !== expenseKeyId(e)) await assertNoDuplicate(after, admin, e.id);
  await updateDoc(doc(db, 'expenses', e.id), {
    ...patch,
    editRequest: null,
    editedBy: r.byName,
    editedAt: Date.now(),
    updatedAt: serverTimestamp(),
    history: arrayUnion(hist(`Edit by ${r.byName} approved: ${changeText(r.changes || [])}`, admin)),
  });
  await moveKey(e, after, admin).catch(() => {});
}
export const rejectExpenseEdit = (e, profile, note) =>
  updateDoc(doc(db, 'expenses', e.id), {
    editRequest: null,
    updatedAt: serverTimestamp(),
    history: arrayUnion(hist(profile.role === 'admin' ? `Edit by ${e.editRequest ? e.editRequest.byName : ''} rejected` : `Edit request withdrawn by ${profile.name}`, profile, note)),
  });

// Admin changes the expense type (category) of any expense, with its "expense for", child or person.
// Leaving Farm removes the crop link; moving to Event needs the event.
export async function changeExpenseCategory(e, admin, d) {
  const leavingFarm = e.category === 'farm' && d.category !== 'farm';
  const after = { ...e, category: d.category };
  if (expenseKeyId(after) !== expenseKeyId(e)) await assertNoDuplicate(after, admin, e.id);
  const from = catLabelPlain(e);
  const tf = typeFields(d);
  const patch = {
    category: d.category,
    ...tf,
    ...(d.category === 'event' ? { eventId: d.event.id, eventName: d.event.name, eventViewers: d.event.expenseViewers || [] } : {}),
    ...(leavingFarm ? { cropIds: [], cropId: null, cropName: null, farmIds: [], farmId: null, farmName: null } : {}),
    updatedAt: serverTimestamp(),
  };
  const to = catLabelPlain({ ...e, ...patch });
  patch.history = arrayUnion(hist(`Expense type changed: ${from} → ${to}`, admin));
  await updateDoc(doc(db, 'expenses', e.id), patch);
  await moveKey(e, after, admin);
}
const CAT_NAMES = { home: 'Home', farm: 'Farm', child: 'Child', personal: 'Personal', other: 'Other', vehicle: 'Car / 2-wheeler', event: 'Event', gift: 'Gifts' };
const catLabelPlain = (x) =>
  [CAT_NAMES[x.category] || x.category, x.subTypeLabel, x.childName, x.personName].filter(Boolean).join(' · ');

// The bank debit was the payment for an existing expense (so it isn't added again)
export const linkBankTxn = (txnId, expenseId, profile) =>
  updateDoc(doc(db, 'bankTxns', txnId), {
    status: 'linked',
    expenseId,
    linkedBy: profile.id,
    linkedByName: profile.name,
    linkedAt: serverTimestamp(),
  });

export const rejectBankTxn = (admin, id, reason) =>
  updateDoc(doc(db, 'bankTxns', id), {
    status: 'rejected',
    rejectReason: reason || '',
    reviewedBy: admin.id,
    reviewedByName: admin.name,
    reviewedAt: serverTimestamp(),
  });

// Admin corrects a bank transaction (any status). reopen = send a rejected / linked one back for review.
export const updateBankTxn = (admin, txn, f, { reopen } = {}) =>
  updateDoc(doc(db, 'bankTxns', txn.id), {
    amount: Number(f.amount),
    merchant: (f.merchant || '').trim() || 'Bank payment',
    bank: (f.bank || '').trim() || txn.bank || 'Bank',
    account: (f.account || '').trim(),
    mode: f.mode || txn.mode || '',
    ref: (f.ref || '').trim(),
    date: f.date,
    editedBy: admin.id,
    editedByName: admin.name,
    editedAt: serverTimestamp(),
    ...(reopen ? { status: 'pending', expenseId: null, rejectReason: '' } : {}),
  });

// Admin deletes a bank transaction record. An expense already created from it is not touched.
export const deleteBankTxn = (id) => deleteDoc(doc(db, 'bankTxns', id));

// ---------- lend / borrow (loans) ----------
// Admin sees all records; users & supervisors see only what they created.
// Others see what they created plus loans the admin shared with them (to record payments).
export function watchLoans(profile, cb) {
  const col = collection(db, 'loans');
  if (profile.role === 'admin') return listen(col, cb);
  let own = null;
  let shared = null;
  const emit = () => {
    if (!own || !shared) return;
    const m = new Map();
    [...own, ...shared].forEach((l) => m.set(l.id, l));
    cb([...m.values()].sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt)));
  };
  const u1 = listen(query(col, where('createdBy', '==', profile.id)), (x) => ((own = x), emit()));
  const u2 = listen(query(col, where('sharedWith', 'array-contains', profile.id)), (x) => ((shared = x), emit()));
  return () => {
    u1();
    u2();
  };
}

// Admin: let supervisors / users see a loan and record its payments
export const setLoanAccess = (id, users) =>
  updateDoc(doc(db, 'loans', id), {
    sharedWith: users.map((u) => u.id),
    sharedNames: Object.fromEntries(users.map((u) => [u.id, u.name])),
    updatedAt: serverTimestamp(),
  });
export const watchLoan = (id, cb) => listenDoc(doc(db, 'loans', id), cb);

// Monthly EMI details (stored only for EMI loans)
const emiFields = (f) =>
  f.repaymentType === 'monthly'
    ? {
        interestType: 'emi',
        rate: Number(f.annualRate || 0),
        ratePer: 'year',
        repayment: {
          type: 'monthly',
          annualRate: Number(f.annualRate || 0),
          tenureMonths: Number(f.tenureMonths),
          emiAmount: Number(f.emiAmount),
          emiDay: Number(f.emiDay),
          firstEmiDate: f.firstEmiDate,
          accountNumber: (f.accountNumber || '').trim(),
        },
      }
    : { repayment: null };

const freshEmiState = (f) => {
  const months = monthsFor(Number(f.principal), Number(f.annualRate || 0), Number(f.emiAmount));
  return { outstanding: Number(f.principal), paidCount: 0, nextDueDate: f.firstEmiDate, remainingMonths: Number.isFinite(months) ? months : null };
};

const loanFields = (f) => ({
  type: f.type, // 'lent' | 'borrowed'
  partyType: f.partyType, // 'bank' | 'friend' | 'other'
  partyName: f.partyName.trim(),
  partyPhone: (f.partyPhone || '').trim(),
  principal: Number(f.principal),
  interestType: f.interestType, // 'none' | 'simple' | 'compound'
  rate: f.interestType === 'none' ? 0 : Number(f.rate || 0),
  ratePer: f.ratePer, // 'month' | 'year'
  startDate: f.startDate,
  dueDate: f.dueDate || null,
  notes: (f.notes || '').trim(),
  // new loan (money actually received now) vs. an older loan being recorded
  isNew: f.type === 'borrowed' && !!f.isNew,
  ...emiFields(f),
});

export async function createLoan(profile, f) {
  const ref = await addDoc(collection(db, 'loans'), {
    ...loanFields(f),
    emiState: f.repaymentType === 'monthly' ? freshEmiState(f) : null,
    status: 'active',
    closedOn: null,
    payments: [],
    createdBy: profile.id,
    createdByName: profile.name,
    createdByRole: profile.role,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await syncLoanReceived(ref.id, profile, f);
  return ref;
}

// A new borrowed loan is money received: keep a matching Received Funds entry
async function syncLoanReceived(loanId, profile, f) {
  const id = `loan_${loanId}`;
  if (f.type === 'borrowed' && f.isNew)
    await setAutoReceived(profile, id, {
      amount: Number(f.principal),
      date: f.startDate,
      party: f.partyName.trim(),
      note: 'Loan taken',
      fundType: 'loan',
      fundTypeLabel: 'Loan',
      source: 'loan',
      loanId,
    }).catch((e) => console.warn('Could not add loan to received funds', e));
  else await deleteDoc(doc(db, 'moneyEntries', id)).catch(() => {});
}

// resetEmi: recalculate the EMI schedule (only when no payments have been recorded yet)
export async function updateLoan(id, f, { resetEmi, profile } = {}) {
  await updateDoc(doc(db, 'loans', id), {
    ...loanFields(f),
    ...(resetEmi ? { emiState: f.repaymentType === 'monthly' ? freshEmiState(f) : null } : {}),
    updatedAt: serverTimestamp(),
  });
  if (profile) await syncLoanReceived(id, profile, f);
}

// ---- EMI events ----
const finite = (n) => (Number.isFinite(n) ? n : null);
const by = (p) => ({ by: p.id, byName: p.name, at: Date.now() });

// EMI deducted / paid (optionally with an extra prepayment)
export async function recordEmi(loan, profile, { amount, extra, date }) {
  const rp = loan.repayment;
  const due = loan.emiState.nextDueDate;
  const r = applyEmi(loan.emiState, loan.rate, rp.emiAmount, { amount, extra, dueDate: due, emiDay: rp.emiDay });
  const entries = [
    { id: `emi_${due}_${Date.now()}`, kind: 'emi', amount: Number(amount), interestPart: r.interest, principalPart: r.principalPart, dueDate: due, date: date || due, note: `EMI due ${due}`, ...by(profile) },
  ];
  if (r.extraPaid > 0)
    entries.push({ id: `extra_${Date.now()}`, kind: 'extra', amount: r.extraPaid, interestPart: 0, principalPart: r.extraPaid, dueDate: due, date: date || due, note: 'Extra payment (reduces principal)', ...by(profile) });
  const closed = r.state.outstanding <= 0.5;
  await updateDoc(doc(db, 'loans', loan.id), {
    emiState: { ...r.state, remainingMonths: closed ? 0 : finite(r.state.remainingMonths) },
    payments: arrayUnion(...entries),
    ...(closed ? { status: 'closed', closedOn: date || due } : {}),
    updatedAt: serverTimestamp(),
  });
  return { closed, ...r };
}

// Extra payment any time (reduces principal and tenure; EMI stays the same)
export async function recordExtraPayment(loan, profile, { amount, date, note }) {
  const st = loan.emiState;
  const outstanding = Math.max(0, Math.round((st.outstanding - Number(amount)) * 100) / 100);
  const closed = outstanding <= 0.5;
  await updateDoc(doc(db, 'loans', loan.id), {
    emiState: { ...st, outstanding, remainingMonths: closed ? 0 : finite(monthsFor(outstanding, loan.rate, loan.repayment.emiAmount)) },
    payments: arrayUnion({ id: `extra_${Date.now()}`, kind: 'extra', amount: Number(amount), interestPart: 0, principalPart: Number(amount), date, note: note || 'Extra payment (reduces principal)', ...by(profile) }),
    ...(closed ? { status: 'closed', closedOn: date } : {}),
    updatedAt: serverTimestamp(),
  });
}

// EMI not paid this month: interest is added to the balance
export async function missEmi(loan, profile) {
  const rp = loan.repayment;
  const due = loan.emiState.nextDueDate;
  const r = applyMissed(loan.emiState, loan.rate, rp.emiAmount, { dueDate: due, emiDay: rp.emiDay });
  await updateDoc(doc(db, 'loans', loan.id), {
    emiState: { ...r.state, remainingMonths: finite(r.state.remainingMonths) },
    payments: arrayUnion({ id: `missed_${due}_${Date.now()}`, kind: 'missed', amount: 0, interestPart: 0, interestAdded: r.interest, dueDate: due, date: due, note: `EMI due ${due} not paid · interest added`, ...by(profile) }),
    updatedAt: serverTimestamp(),
  });
}

// Admin: change the interest rate. keep = 'emi' (tenure changes) or 'tenure' (EMI changes)
export async function changeEmiRate(loan, profile, newRate, keep = 'emi') {
  const st = loan.emiState;
  const oldRate = loan.rate;
  let emiAmount = loan.repayment.emiAmount;
  let remaining;
  if (keep === 'tenure' && st.remainingMonths) {
    remaining = st.remainingMonths;
    emiAmount = emiFor(st.outstanding, newRate, remaining);
  } else {
    remaining = monthsFor(st.outstanding, newRate, emiAmount);
  }
  await updateDoc(doc(db, 'loans', loan.id), {
    rate: Number(newRate),
    'repayment.annualRate': Number(newRate),
    'repayment.emiAmount': emiAmount,
    emiState: { ...st, remainingMonths: finite(remaining) },
    payments: arrayUnion({
      id: `rate_${Date.now()}`,
      kind: 'rate',
      amount: 0,
      interestPart: 0,
      date: new Date().toISOString().slice(0, 10),
      note: `Rate ${oldRate}% → ${newRate}% · ${keep === 'tenure' ? `EMI now ₹${emiAmount}` : `tenure now ${Number.isFinite(remaining) ? remaining + ' months' : 'never ends (EMI too low)'}`}`,
      ...by(profile),
    }),
    updatedAt: serverTimestamp(),
  });
  return { emiAmount, remaining };
}

// Record payment: interest and principal entered separately (each reduces its own balance), optional UTR.
// Money received back on a lent loan is also added to Received Funds.
export async function addLoanPayment(loan, profile, { interest, principal, date, utr, note }) {
  const i = r2(Number(interest) || 0);
  const p = r2(Number(principal) || 0);
  const pay = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    amount: r2(i + p),
    interestPart: i,
    principalPart: p,
    split: true,
    utr: (utr || '').trim(),
    date,
    note: (note || '').trim(),
    by: profile.id,
    byName: profile.name,
    at: Date.now(),
  };
  const batch = writeBatch(db);
  batch.update(doc(db, 'loans', loan.id), { payments: arrayUnion(pay), updatedAt: serverTimestamp() });
  if (loan.type === 'lent')
    batch.set(doc(db, 'moneyEntries', `loanpay_${pay.id}`), {
      book: 'received',
      direction: 'in',
      amount: pay.amount,
      date,
      party: loan.partyName,
      mode: pay.utr ? 'Bank transfer' : '',
      note: [`Loan repayment · interest ${money0(i)} · principal ${money0(p)}`, pay.note].filter(Boolean).join(' · '),
      ...(pay.utr ? { payRef: pay.utr } : {}),
      fundType: 'loanrepay',
      fundTypeLabel: 'Loan repayment',
      source: 'loanpay',
      loanId: loan.id,
      payId: pay.id,
      createdBy: profile.id,
      createdByName: profile.name,
      createdAt: serverTimestamp(),
    });
  await batch.commit();
  return pay;
}

export async function removeLoanPayment(id, payment) {
  await updateDoc(doc(db, 'loans', id), { payments: arrayRemove(payment), updatedAt: serverTimestamp() });
  await deleteDoc(doc(db, 'moneyEntries', `loanpay_${payment.id}`)).catch(() => {});
}

export const setLoanStatus = (id, status, closedOn) =>
  updateDoc(doc(db, 'loans', id), { status, closedOn: status === 'closed' ? closedOn : null, updatedAt: serverTimestamp() });

export async function deleteLoan(id, loan) {
  // repayments that were added to Received Funds (removed first: the rules check the loan)
  await Promise.all(((loan && loan.payments) || []).map((p) => deleteDoc(doc(db, 'moneyEntries', `loanpay_${p.id}`)).catch(() => {})));
  await deleteDoc(doc(db, 'moneyEntries', `loan_${id}`)).catch(() => {});
  await deleteDoc(doc(db, 'loans', id));
}

// ---------- money books: share market, Pratima ----------
// Entries: { book: 'share'|'pratima', direction: 'out'|'in'|'value', amount, date, party, mode, note }
export function watchMoneyEntries(profile, book, cb) {
  const col = collection(db, 'moneyEntries');
  const q =
    profile.role === 'admin' || ((book === 'share' || book === 'gold') && profile.investAccess)
      ? query(col, where('book', '==', book))
      : book === 'personal'
      ? query(col, where('book', '==', book), where('recipientUid', '==', profile.id)) // money given to me
      : query(col, where('book', '==', book), where('createdBy', '==', profile.id));
  return listen(q, cb);
}
// Extra fields kept on personal-expense / received-fund entries
const MONEY_EXTRA = ['personId', 'recipientUid', 'receivedId', 'receivedLabel', 'payRef', 'upiId', 'fundType', 'fundTypeLabel', 'company', 'month', 'year',
  // share market: account holder · gold: purity, grams, rate per gram, ornaments, shop
  'holderId', 'holderName', 'purity', 'grams', 'ratePerGram', 'ornament', 'shop', 'currency', 'goldValue', 'makingCharges', 'taxPct', 'taxAmount', 'cardChargePct', 'cardCharges', 'items', 'vendorId',
  // share market: which share, how many, at what price
  'shareId', 'shareName', 'symbol', 'qty', 'price'];
export const addMoneyEntry = (profile, book, e) =>
  addDoc(collection(db, 'moneyEntries'), {
    book,
    direction: e.direction,
    amount: Number(e.amount),
    date: e.date,
    party: (e.party || '').trim(),
    mode: e.mode || '',
    note: (e.note || '').trim(),
    ...Object.fromEntries(MONEY_EXTRA.filter((k) => e[k] != null && e[k] !== '').map((k) => [k, e[k]])),
    createdBy: profile.id,
    createdByName: profile.name,
    createdAt: serverTimestamp(),
  });
export const deleteMoneyEntry = (id) => deleteDoc(doc(db, 'moneyEntries', id));
// Edit an entry (admin, or whoever created it); who created it never changes
export const updateMoneyEntry = (id, profile, e) =>
  updateDoc(doc(db, 'moneyEntries', id), {
    ...(e.direction ? { direction: e.direction } : {}),
    amount: Number(e.amount),
    date: e.date,
    party: (e.party || '').trim(),
    mode: e.mode || '',
    note: (e.note || '').trim(),
    ...Object.fromEntries(MONEY_EXTRA.filter((k) => e[k] !== undefined).map((k) => [k, e[k] === '' ? null : e[k]])),
    editedBy: profile.id,
    editedByName: profile.name,
    updatedAt: serverTimestamp(),
  });

// ---------- events (marriage, function, trip…) ----------
// Admin creates events and grants access (members). Only members can add expenses to an event.
export function watchEvents(profile, cb) {
  const col = collection(db, 'events');
  if (profile.role === 'admin') return listen(col, cb);
  return listen(query(col, where('members', 'array-contains', profile.id)), cb);
}
export const watchEvent = (id, cb) => listenDoc(doc(db, 'events', id), cb);

// Admin: all expenses of the event. Members: only the ones they raised.
// Admin: all expenses of the event. Members with "can see all expenses": all of them too.
// Other members: only the ones they raised.
export function watchEventExpenses(profile, eventId, cb, canSeeAll = false) {
  const col = collection(db, 'expenses');
  if (profile.role === 'admin') return listen(query(col, where('eventId', '==', eventId)), cb);
  const mine = query(col, where('eventId', '==', eventId), where('requestedBy', '==', profile.id));
  if (!canSeeAll) return listen(mine, cb);
  // viewer: everything shared with me (filtered to this event) + my own, merged
  let shared = null;
  let own = null;
  const emit = () => {
    if (!shared || !own) return;
    const m = new Map();
    [...shared.filter((e) => e.eventId === eventId), ...own].forEach((e) => m.set(e.id, e));
    cb([...m.values()].sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt)));
  };
  const u1 = listen(query(col, where('eventViewers', 'array-contains', profile.id)), (x) => ((shared = x), emit()));
  const u2 = listen(mine, (x) => ((own = x), emit()));
  return () => {
    u1();
    u2();
  };
}

// Admin changed who can see the event's expenses → update the list on every expense of the event
export async function syncEventViewers(eventId, viewers) {
  const snap = await getDocs(query(collection(db, 'expenses'), where('eventId', '==', eventId)));
  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = writeBatch(db);
    snap.docs.slice(i, i + 400).forEach((d) => batch.update(d.ref, { eventViewers: viewers }));
    await batch.commit();
  }
}

const eventFields = (f, users) => ({
  name: f.name.trim(),
  type: f.type,
  startDate: f.startDate,
  endDate: f.endDate || null,
  location: (f.location || '').trim(),
  budget: f.budget ? Number(f.budget) : null,
  description: (f.description || '').trim(),
  members: f.members,
  // members allowed to see ALL expenses of the event (not just their own)
  expenseViewers: (f.expenseViewers || []).filter((id) => f.members.includes(id)),
  memberNames: Object.fromEntries(f.members.map((id) => [id, users.find((u) => u.id === id)?.name || (f.memberNames || {})[id] || 'Member'])),
  status: f.status,
});

// Admin, or a supervisor (who is always a member and can see every expense of their own event)
export function createEvent(profile, f, users) {
  const sup = profile.role === 'supervisor';
  const members = sup ? [...new Set([profile.id, ...f.members])] : f.members;
  const viewers = sup ? [...new Set([profile.id, ...(f.expenseViewers || [])])] : f.expenseViewers;
  const all = sup ? [{ id: profile.id, name: profile.name }, ...users] : users;
  return addDoc(collection(db, 'events'), {
    ...eventFields({ ...f, members, expenseViewers: viewers }, all),
    createdBy: profile.id,
    createdByName: profile.name,
    createdByRole: profile.role,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

// prev: the event before the change (expenses are only re-synced when "can see all" changed)
export async function updateEvent(id, f, users, prev) {
  const data = eventFields(f, users);
  await updateDoc(doc(db, 'events', id), { ...data, updatedAt: serverTimestamp() });
  const before = [...((prev && prev.expenseViewers) || [])].sort().join(',');
  if (!prev || before !== [...data.expenseViewers].sort().join(',')) await syncEventViewers(id, data.expenseViewers);
}

// Admin deletes an event. Its expenses are kept (with the event name as text) but no longer linked.
export async function deleteEvent(ev, admin) {
  const snap = await getDocs(query(collection(db, 'expenses'), where('eventId', '==', ev.id)));
  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = writeBatch(db);
    snap.docs.slice(i, i + 400).forEach((d) =>
      batch.update(d.ref, {
        eventId: null,
        eventViewers: [],
        updatedAt: serverTimestamp(),
        history: arrayUnion(hist(`Event "${ev.name}" deleted: expense kept, no longer linked`, admin)),
      })
    );
    await batch.commit();
  }
  await deleteDoc(doc(db, 'events', ev.id));
  return snap.size;
}
export const setEventStatus = (id, status) => updateDoc(doc(db, 'events', id), { status, updatedAt: serverTimestamp() });

// Admin adds an expense directly (optionally for an event and/or a crop):
// either already paid, or sent straight to a supervisor to process.
export async function createAdminExpense(admin, d, { how, supervisor, paymentMode }) {
  const paid = how === 'paid';
  const data = {
    title: d.title.trim(),
    description: (d.description || '').trim(),
    category: d.category,
    ...typeFields(d),
    eventId: d.event ? d.event.id : null,
    eventName: d.event ? d.event.name : null,
    eventViewers: d.event ? d.event.expenseViewers || [] : [],
    ...itemFields(d),
    amount: Number(d.amount),
    expenseDate: d.expenseDate,
    vendorId: d.vendor ? d.vendor.id : null,
    vendorName: d.vendor ? d.vendor.name : 'No vendor',
    requestedBy: admin.id,
    requestedByName: admin.name,
    status: paid ? 'paid' : 'approved',
    source: 'admin',
    supervisorId: paid ? null : supervisor.id,
    supervisorName: paid ? null : supervisor.name,
    ...(paid ? { paidAmount: Number(d.amount), paymentMode, paymentRef: '' } : {}),
    bills: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    approvedAt: serverTimestamp(),
    history: [
      hist(d.event ? `Added to event "${d.event.name}" by admin` : d.crop ? `Added for crop ${d.crop.cropName} by admin` : 'Added by admin', admin),
      hist(paid ? `Paid directly (${paymentMode})` : `Assigned to ${supervisor.name}`, admin),
    ],
  };
  const keyId = await assertNoDuplicate(data, admin);
  const ref = doc(collection(db, 'expenses'));
  const batch = writeBatch(db);
  batch.set(ref, data);
  if (keyId) batch.set(doc(db, 'expenseKeys', keyId), keyDoc(keyId, ref.id, data, admin));
  await commitWithKey(batch, keyId);
  return ref;
}

// Expenses of one crop. Admin: all; others: only their own.
export function watchCropExpenses(profile, cropId, cb) {
  const col = collection(db, 'expenses');
  if (profile.role === 'admin') return listen(query(col, where('cropId', '==', cropId)), cb);
  return listen(query(col, where('cropId', '==', cropId), where('requestedBy', '==', profile.id)), cb);
}

// Admin links / unlinks an existing expense to an event
export const setExpenseEvent = (id, admin, event) =>
  updateDoc(doc(db, 'expenses', id), {
    eventId: event ? event.id : null,
    eventName: event ? event.name : null,
    eventViewers: event ? event.expenseViewers || [] : [],
    updatedAt: serverTimestamp(),
    history: arrayUnion(hist(event ? `Linked to event "${event.name}"` : 'Removed from event', admin)),
  });

// ---------- admin deletes ----------
// Expense: also removes its bill files and, for pre-funded expenses, the fund deduction (so the balance is restored)
export async function deleteExpense(e) {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'expenses', e.id));
  if (e.fundingMode === 'prefund' && e.status === 'settled') batch.delete(doc(db, 'fundTxns', `exp_${e.id}`));
  const [spends, uses] = await Promise.all([
    getDocs(query(collection(db, 'fundTxns'), where('expenseId', '==', e.id))).catch(() => null),
    getDocs(query(collection(db, 'fundUses'), where('expenseId', '==', e.id))).catch(() => null),
  ]);
  if (spends) spends.docs.forEach((d) => batch.delete(d.ref));
  if (uses) uses.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
  await Promise.all((e.bills || []).map((b) => (b.path ? deleteObject(storageRef(storage, b.path)).catch(() => {}) : null)));
  await releaseKey(e);
}

// Farm: also deletes its crops. Expenses keep the farm/crop name as text.
export async function deleteFarm(farmId, crops) {
  const batch = writeBatch(db);
  crops.filter((c) => c.farmId === farmId).forEach((c) => batch.delete(doc(db, 'crops', c.id)));
  batch.delete(doc(db, 'farms', farmId));
  await batch.commit();
}

export const deleteCrop = (id) => deleteDoc(doc(db, 'crops', id));

// ---------- dropdown lists (farm types, fertilizers, children) ----------
// Marathi names for names people type (admin keeps them): meta/translations { map: { english: marathi } }
export const watchTranslations = (cb) => listenDoc(doc(db, 'meta', 'translations'), cb);
export const saveTranslation = (admin, en, mr) =>
  setDoc(doc(db, 'meta', 'translations'), { map: { [en.trim().toLowerCase()]: mr.trim() }, updatedAt: serverTimestamp(), updatedBy: admin.name }, { merge: true });
export const removeTranslation = (en) => updateDoc(doc(db, 'meta', 'translations'), new FieldPath('map', en.trim().toLowerCase()), deleteField());
export const watchMasterItems = (cb) => listen(collection(db, 'masterItems'), cb);
export const deleteMasterItem = (id) => deleteDoc(doc(db, 'masterItems', id));
export const updateMasterItem = (id, patch) => updateDoc(doc(db, 'masterItems', id), patch);
export const addMasterItem = (profile, list, name, extra = {}) =>
  addDoc(collection(db, 'masterItems'), {
    list, // 'farmType' | 'fertilizer' | 'child'
    name: name.trim(),
    ...extra,
    active: true,
    createdBy: profile.id,
    createdByName: profile.name,
    createdAt: serverTimestamp(),
  });
export const setMasterItemActive = (id, active) => updateDoc(doc(db, 'masterItems', id), { active });

// ---------- fund settlement (admin ↔ supervisor) ----------
export function watchSettlements(profile, cb) {
  const col = collection(db, 'settlements');
  if (profile.role === 'admin') return listen(col, cb);
  return listen(query(col, where('supervisorId', '==', profile.id)), cb);
}

export async function createSettlement(admin, sup, expenses, { mode, ref, note }) {
  const batch = writeBatch(db);
  const sRef = doc(collection(db, 'settlements'));
  const amount = expenses.reduce((s, e) => s + Number(e.paidAmount ?? e.amount), 0);
  batch.set(sRef, {
    supervisorId: sup.id,
    supervisorName: sup.name,
    amount,
    count: expenses.length,
    expenseIds: expenses.map((e) => e.id),
    mode,
    ref: ref || '',
    note: note || '',
    status: 'pending',
    createdBy: admin.id,
    createdAt: serverTimestamp(),
  });
  expenses.forEach((e) =>
    batch.update(doc(db, 'expenses', e.id), {
      status: 'settled',
      settlementId: sRef.id,
      settledAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      history: arrayUnion(hist(`Settled with ${sup.name} (${mode})`, admin, note)),
    })
  );
  await batch.commit();
}

// Admin deletes a settlement: its expenses go back to "Processed" (waiting to be settled again)
export async function deleteSettlement(s, admin) {
  const batch = writeBatch(db);
  for (const id of s.expenseIds || []) {
    const snap = await getDoc(doc(db, 'expenses', id));
    if (snap.exists() && snap.data().status === 'settled' && snap.data().settlementId === s.id)
      batch.update(doc(db, 'expenses', id), {
        status: 'processed',
        settlementId: null,
        settledAt: null,
        updatedAt: serverTimestamp(),
        history: arrayUnion(hist('Settlement deleted: back to processed', admin)),
      });
  }
  batch.delete(doc(db, 'settlements', s.id));
  await batch.commit();
}

export const confirmSettlement = (id) =>
  updateDoc(doc(db, 'settlements', id), { status: 'confirmed', confirmedAt: serverTimestamp() });

// ---------- received funds (shared) ----------
// Admin & supervisors see all received funds (to pick the source of funds for an expense)
export function watchReceivedFunds(profile, cb) {
  if (!['admin', 'supervisor'].includes(profile.role)) return listen(query(collection(db, 'moneyEntries'), where('book', '==', 'received'), where('createdBy', '==', profile.id)), cb);
  return listen(query(collection(db, 'moneyEntries'), where('book', '==', 'received')), cb);
}

// Received entry created automatically (crop sale, new loan). Fixed id so it can be updated / removed later.
function setAutoReceived(profile, id, d) {
  return setDoc(doc(db, 'moneyEntries', id), {
    book: 'received',
    direction: 'in',
    amount: Number(d.amount),
    date: d.date,
    party: d.party || '',
    mode: d.mode || '',
    note: d.note || '',
    fundType: d.fundType,
    fundTypeLabel: d.fundTypeLabel,
    source: d.source,
    ...(d.cropId ? { cropId: d.cropId, saleId: d.saleId } : {}),
    ...(d.loanId ? { loanId: d.loanId } : {}),
    createdBy: profile.id,
    createdByName: profile.name,
    createdAt: serverTimestamp(),
  });
}

// ---------- source of funds: which received fund (or loan) paid for which expense ----------
export const watchFundUses = (cb) => listen(collection(db, 'fundUses'), cb);

const fundUseDoc = (profile, e, src, amount, date, payId) => ({
  receivedId: src.id,
  receivedLabel: src.label || '',
  loanId: src.loanId || null,
  amount: Number(amount),
  date: date || new Date().toISOString().slice(0, 10),
  expenseId: e.id,
  expenseTitle: e.title || '',
  expenseCategory: e.category || '',
  eventName: e.eventName || null,
  payId: payId || null,
  by: profile.id,
  byName: profile.name,
  role: profile.role,
  createdAt: serverTimestamp(),
});

// Link an already-paid expense (or part of it) to a received fund
export const addFundUse = (profile, e, src, amount, date) => addDoc(collection(db, 'fundUses'), fundUseDoc(profile, e, src, amount, date));
export const deleteFundUse = (id) => deleteDoc(doc(db, 'fundUses', id));

const money0 = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
const r2 = (x) => Math.round(x * 100) / 100;

// ---------- expense payment: full or part ----------
// Admin (paying it personally) or the assigned supervisor records a payment.
//  final = true  → the expense is fully paid: admin → paid · supervisor → processed (post-fund) / settled (pre-fund)
//  final = false → part payment: status "partial", more payments can follow
// source (optional) = received fund that the money came from
export async function recordExpensePayment(e, profile, { amount, mode, ref, note, date, final, source, closeShort }) {
  const amt = r2(Number(amount));
  if (!(amt > 0)) throw new Error('Enter the amount paid.');
  const isAdmin = profile.role === 'admin';
  const prev = e.status === 'partial' ? e.payments || [] : [];
  const paidBefore = e.status === 'partial' ? Number(e.paidAmount || 0) : 0;
  const paidNow = r2(paidBefore + amt);
  const payId = `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const day = date || new Date().toISOString().slice(0, 10);
  const pay = { id: payId, amount: amt, date: day, mode, ref: ref || '', note: note || '', by: profile.id, byName: profile.name, role: profile.role, at: Date.now(), ...(source ? { sourceId: source.id, sourceLabel: source.label || '' } : {}) };
  const balance = Number(e.amount) > 0 ? r2(Number(e.amount) - paidNow) : 0;
  // never close an expense while money is still owed, unless the payer says the rest is waived
  if (final && balance > 0.5 && !closeShort) final = false;
  const prefund = !isAdmin && e.fundingMode === 'prefund';
  const status = !final ? 'partial' : isAdmin ? 'paid' : prefund ? 'settled' : 'processed';
  const label = final
    ? `${prev.length ? 'Final payment' : 'Paid'} ${money0(amt)} (${mode})${prefund ? ' from advance fund' : ''}${balance > 0.5 ? ` · closed with ${money0(balance)} not paid (waived)` : ''}`
    : `Part payment ${money0(amt)} (${mode}) · ${money0(balance)} pending`;

  const batch = writeBatch(db);
  batch.update(doc(db, 'expenses', e.id), {
    status,
    payments: [...prev, pay],
    paidAmount: paidNow,
    ...(final && balance > 0.5 ? { waivedAmount: balance } : {}),
    lastPayId: payId,
    lastPayAmount: amt,
    paymentMode: mode,
    paymentRef: ref || '',
    ...(isAdmin ? { processedBy: 'admin', fundingMode: 'admin', adminNote: note || e.adminNote || '' } : {}),
    ...(isAdmin && !e.approvedAt ? { approvedAt: serverTimestamp() } : {}),
    ...(final ? { processedAt: serverTimestamp() } : {}),
    ...(final && prefund ? { settledAt: serverTimestamp() } : {}),
    updatedAt: serverTimestamp(),
    history: arrayUnion(hist(label + (source ? ` · from ${source.label}` : ''), profile, note)),
  });
  if (prefund)
    batch.set(doc(db, 'fundTxns', `exp_${e.id}_${payId}`), {
      type: 'spend',
      amount: amt,
      supervisorId: profile.id,
      supervisorName: profile.name,
      expenseId: e.id,
      payId,
      note: note || '',
      mode,
      by: profile.id,
      byName: profile.name,
      at: Date.now(),
      createdAt: serverTimestamp(),
    });
  if (source) batch.set(doc(collection(db, 'fundUses')), fundUseDoc(profile, e, source, amt, day, payId));
  await batch.commit();
  return { status, paidNow, balance };
}

// Admin: an expense marked paid although less than its amount was paid → back to "partly paid"
export const reopenAsPartial = (e, admin) =>
  updateDoc(doc(db, 'expenses', e.id), {
    status: 'partial',
    updatedAt: serverTimestamp(),
    history: arrayUnion(hist(`Reopened as part paid: ${money0(e.paidAmount)} of ${money0(e.amount)} paid, ${money0(Number(e.amount) - Number(e.paidAmount))} pending`, admin)),
  });

// ---------- batch settlement: many supervisors' expenses at once ----------
// One settlement record per supervisor, all written together
export async function createSettlementsBatch(admin, expenses, { mode, ref, note }) {
  const groups = {};
  expenses.forEach((e) => {
    (groups[e.supervisorId] = groups[e.supervisorId] || { sup: { id: e.supervisorId, name: e.supervisorName }, list: [] }).list.push(e);
  });
  const batch = writeBatch(db);
  Object.values(groups).forEach(({ sup, list }) => {
    const sRef = doc(collection(db, 'settlements'));
    batch.set(sRef, {
      supervisorId: sup.id,
      supervisorName: sup.name,
      amount: r2(list.reduce((t, e) => t + Number(e.paidAmount ?? e.amount), 0)),
      count: list.length,
      expenseIds: list.map((e) => e.id),
      mode,
      ref: ref || '',
      note: note || '',
      batch: true,
      status: 'pending',
      createdBy: admin.id,
      createdAt: serverTimestamp(),
    });
    list.forEach((e) =>
      batch.update(doc(db, 'expenses', e.id), {
        status: 'settled',
        settlementId: sRef.id,
        settledAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        history: arrayUnion(hist(`Settled with ${sup.name} (${mode}, batch)`, admin, note)),
      })
    );
  });
  await batch.commit();
  return Object.keys(groups).length;
}

// ---------- reminders (for yourself, or the admin / a supervisor sets one for someone else) ----------
// Admin sees all; others see reminders for them and the ones they created.
export function watchReminders(profile, cb) {
  const col = collection(db, 'reminders');
  if (profile.role === 'admin') return listen(col, cb);
  let forMe = null;
  let byMe = null;
  const emit = () => {
    if (!forMe || !byMe) return;
    const m = new Map();
    [...forMe, ...byMe].forEach((r) => m.set(r.id, r));
    cb([...m.values()]);
  };
  const u1 = listen(query(col, where('forUid', '==', profile.id)), (x) => ((forMe = x), emit()));
  const u2 = listen(query(col, where('createdBy', '==', profile.id)), (x) => ((byMe = x), emit()));
  return () => {
    u1();
    u2();
  };
}

// One reminder for several people (each ticks it off on their own); groupId ties them together for editing
export async function addReminders(profile, r, people) {
  const batch = writeBatch(db);
  const groupId = people.length > 1 ? doc(collection(db, 'reminders')).id : null;
  people.forEach((p) => {
    batch.set(doc(collection(db, 'reminders')), {
      title: r.title.trim(),
      note: (r.note || '').trim(),
      date: r.date,
      time: r.time || '',
      repeat: r.repeat || 'none',
      forUid: p.id,
      forName: p.name,
      groupId,
      status: 'open',
      createdBy: profile.id,
      createdByName: profile.name,
      createdByRole: profile.role,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
  return batch.commit();
}

// Edit what a reminder says / when (all copies of a group reminder are changed together)
export async function updateReminder(profile, r, patch) {
  const data = {
    title: patch.title.trim(),
    note: (patch.note || '').trim(),
    date: patch.date,
    time: patch.time || '',
    repeat: patch.repeat || 'none',
    updatedAt: serverTimestamp(),
  };
  if (!r.groupId) return updateDoc(doc(db, 'reminders', r.id), data);
  const snap = await getDocs(query(collection(db, 'reminders'), where('createdBy', '==', profile.id), where('groupId', '==', r.groupId)));
  const batch = writeBatch(db);
  snap.docs.forEach((d) => batch.update(d.ref, data));
  return batch.commit();
}

export const addReminder = (profile, r) =>
  addDoc(collection(db, 'reminders'), {
    title: r.title.trim(),
    note: (r.note || '').trim(),
    date: r.date,
    time: r.time || '',
    repeat: r.repeat || 'none', // none | daily | weekly | monthly | yearly
    forUid: r.forUser.id,
    forName: r.forUser.name,
    status: 'open',
    createdBy: profile.id,
    createdByName: profile.name,
    createdByRole: profile.role,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

// next date for a repeating reminder (month end is kept: 31 Jan → 28 Feb)
export function nextReminderDate(iso, repeat) {
  const [y, m, d] = iso.split('-').map(Number);
  const pad = (x) => String(x).padStart(2, '0');
  const fmt = (dt) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
  if (repeat === 'daily') return fmt(new Date(y, m - 1, d + 1));
  if (repeat === 'weekly') return fmt(new Date(y, m - 1, d + 7));
  if (repeat === 'monthly' || repeat === 'yearly') {
    const ny = repeat === 'yearly' ? y + 1 : m === 12 ? y + 1 : y;
    const nm = repeat === 'yearly' ? m : m === 12 ? 1 : m + 1;
    const last = new Date(ny, nm, 0).getDate();
    return `${ny}-${pad(nm)}-${pad(Math.min(d, last))}`;
  }
  return iso;
}

// Done: a repeating reminder moves to its next date (after today); others are closed
export function completeReminder(r, profile) {
  const base = { doneBy: profile.id, doneByName: profile.name, lastDoneAt: Date.now(), updatedAt: serverTimestamp() };
  if (r.repeat && r.repeat !== 'none') {
    const n = new Date();
    const today = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; // local date
    let next = nextReminderDate(r.date, r.repeat);
    for (let i = 0; i < 400 && next <= today; i++) next = nextReminderDate(next, r.repeat);
    return updateDoc(doc(db, 'reminders', r.id), { ...base, date: next });
  }
  return updateDoc(doc(db, 'reminders', r.id), { ...base, status: 'done', doneAt: Date.now() });
}
export const reopenReminder = (r) => updateDoc(doc(db, 'reminders', r.id), { status: 'open', doneAt: null, updatedAt: serverTimestamp() });
export const deleteReminder = (id) => deleteDoc(doc(db, 'reminders', id));
