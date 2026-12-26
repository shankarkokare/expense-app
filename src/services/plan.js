import { collection, doc, addDoc, setDoc, updateDoc, deleteDoc, onSnapshot, query, where, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { createAdminExpense } from './db';

const rows = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }));
const listen = (q, cb) =>
  onSnapshot(
    q,
    (s) => cb(rows(s)),
    (e) => {
      console.warn('plan listen', e);
      cb([]);
    }
  );
const listenDoc = (ref, cb) =>
  onSnapshot(
    ref,
    (s) => cb(s.exists() ? { id: s.id, ...s.data({ serverTimestamps: 'estimate' }) } : false),
    () => cb(false)
  );
export const newId = () => Math.random().toString(36).slice(2, 10);
const by = (p) => ({ updatedBy: p.id, updatedByName: p.name, updatedAt: serverTimestamp() });

// ---------- people directory (names of approved app users, kept by the admin) ----------
export const publishDirectory = (users) =>
  setDoc(doc(db, 'meta', 'directory'), {
    people: Object.fromEntries(users.filter((u) => u.status === 'approved').map((u) => [u.id, u.name || 'User'])),
    updatedAt: serverTimestamp(),
  });
export const watchDirectory = (cb) => listenDoc(doc(db, 'meta', 'directory'), (d) => cb(d ? d.people || {} : {}));

// ---------- event planning: events/{id}/plan — activities, tasks, payments ----------
const planCol = (eventId) => collection(db, 'events', eventId, 'plan');
export const watchPlan = (eventId, cb) => listen(planCol(eventId), cb);
export const addPlanItem = (eventId, profile, data) => addDoc(planCol(eventId), { ...data, createdBy: profile.id, createdByName: profile.name, createdAt: serverTimestamp(), ...by(profile) });
export const updatePlanItem = (eventId, id, profile, data) => updateDoc(doc(db, 'events', eventId, 'plan', id), { ...data, ...by(profile) });
export const deletePlanItem = (eventId, id) => deleteDoc(doc(db, 'events', eventId, 'plan', id));

// ---------- trips: trips/{id} and trips/{id}/items (expenses and settle-ups) ----------
export const watchTrips = (profile, cb) =>
  listen(profile.role === 'admin' ? collection(db, 'trips') : query(collection(db, 'trips'), where('members', 'array-contains', profile.id)), cb);
export const watchTrip = (id, cb) => listenDoc(doc(db, 'trips', id), cb);
export const saveTrip = (id, profile, input) => {
  const { keepMembers, ...data } = input;
  const members = [...new Set([profile.id, ...data.people.filter((p) => p.uid).map((p) => p.uid)])];
  if (id) return updateDoc(doc(db, 'trips', id), { ...data, members: [...new Set([...(keepMembers || []), ...members])], ...by(profile) });
  return addDoc(collection(db, 'trips'), { ...data, members, status: 'active', createdBy: profile.id, createdByName: profile.name, createdAt: serverTimestamp(), ...by(profile) });
};
export const setTripStatus = (id, profile, status) => updateDoc(doc(db, 'trips', id), { status, ...by(profile) });
export const deleteTrip = (id) => deleteDoc(doc(db, 'trips', id));
const itemCol = (tripId) => collection(db, 'trips', tripId, 'items');
export const watchTripItems = (tripId, cb) => listen(itemCol(tripId), cb);
export const saveTripItem = (tripId, id, profile, data) =>
  id ? updateDoc(doc(db, 'trips', tripId, 'items', id), { ...data, ...by(profile) }) : addDoc(itemCol(tripId), { ...data, createdBy: profile.id, createdByName: profile.name, createdAt: serverTimestamp(), ...by(profile) });
export const deleteTripItem = (tripId, id) => deleteDoc(doc(db, 'trips', tripId, 'items', id));

// trip day plans: trips/{id}/plans — only the days that have something planned
const dayCol = (tripId) => collection(db, 'trips', tripId, 'plans');
export const watchTripPlans = (tripId, cb) => listen(dayCol(tripId), cb);
export const saveTripPlan = (tripId, id, profile, data) =>
  id ? updateDoc(doc(db, 'trips', tripId, 'plans', id), { ...data, ...by(profile) }) : addDoc(dayCol(tripId), { ...data, createdBy: profile.id, createdByName: profile.name, createdAt: serverTimestamp(), ...by(profile) });
export const deleteTripPlan = (tripId, id) => deleteDoc(doc(db, 'trips', tripId, 'plans', id));
export const addTripGuest = (tripId, people, profile) => updateDoc(doc(db, 'trips', tripId), { people, ...by(profile) });

// ---------- bank loans: bankLoans/{id} and bankLoans/{id}/payments ----------
export const watchBankLoans = (cb) => listen(collection(db, 'bankLoans'), cb);
export const watchBankLoan = (id, cb) => listenDoc(doc(db, 'bankLoans', id), cb);
export const saveBankLoan = (id, profile, data) =>
  id ? updateDoc(doc(db, 'bankLoans', id), { ...data, ...by(profile) }) : addDoc(collection(db, 'bankLoans'), { ...data, status: 'active', createdBy: profile.id, createdByName: profile.name, createdAt: serverTimestamp(), ...by(profile) });
export const deleteBankLoan = (id) => deleteDoc(doc(db, 'bankLoans', id));
export const watchLoanPayments = (id, cb) => listen(collection(db, 'bankLoans', id, 'payments'), cb);
// a payment lowers the principal still pending by its principal part
export async function addLoanPayment(loan, profile, p) {
  await addDoc(collection(db, 'bankLoans', loan.id, 'payments'), { ...p, createdBy: profile.id, createdByName: profile.name, createdAt: serverTimestamp() });
  const left = Math.max(0, Math.round(((Number(loan.principalPending) || 0) - (Number(p.principal) || 0)) * 100) / 100);
  const patch = { principalPending: left, lastPaidOn: p.date, ...by(profile) };
  if (p.kind === 'renewal' && p.nextRenewal) patch.renewalDate = p.nextRenewal;
  if (p.kind === 'interest' && p.nextInterest) patch.interestDate = p.nextInterest;
  return updateDoc(doc(db, 'bankLoans', loan.id), patch);
}
export async function deleteLoanPayment(loan, profile, p) {
  await deleteDoc(doc(db, 'bankLoans', loan.id, 'payments', p.id));
  return updateDoc(doc(db, 'bankLoans', loan.id), { principalPending: Math.round(((Number(loan.principalPending) || 0) + (Number(p.principal) || 0)) * 100) / 100, ...by(profile) });
}
export const setMoneyAccess = (uid, on) => updateDoc(doc(db, 'users', uid), { moneyAccess: !!on, statusUpdatedAt: serverTimestamp() });
export const setLoanAccess = (uid, on) => updateDoc(doc(db, 'users', uid), { loanAccess: !!on, statusUpdatedAt: serverTimestamp() });

// ---------- admin purchase: an estimated need becomes a paid expense of the event ----------
export async function purchaseForEvent(admin, ev, p) {
  const ref = await createAdminExpense(
    admin,
    {
      title: p.title,
      description: [p.note, p.ref ? `UTR / ref ${p.ref}` : null, p.estimate ? `Estimate was ₹${p.estimate}` : null].filter(Boolean).join(' · '),
      category: 'event',
      event: ev,
      items: [],
      amount: Number(p.amount),
      expenseDate: p.date,
      vendor: p.paidTo ? { id: null, name: p.paidTo } : null,
    },
    { how: 'paid', paymentMode: p.mode }
  );
  return ref.id;
}
