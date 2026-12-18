/**
 * Expense Manager · WhatsApp integration (Meta WhatsApp Business Cloud API)
 *
 *  1. onExpenseApproved     When admin approves a request, send a purchase order to the vendor on WhatsApp.
 *  2. whatsappWebhook       Receives vendor replies. Photos/PDFs are saved as bills on the matching expense.
 *                           Also tracks delivered/read status of the order message.
 *  3. resendVendorWhatsApp  Admin or assigned supervisor can (re)send the order from the app.
 *  4. resolveInboxBill      Admin attaches (or discards) a WhatsApp bill that couldn't be matched automatically.
 *
 * How a vendor's bill is matched to an expense (first that works):
 *   a) vendor used WhatsApp "Reply" on the order message
 *   b) caption contains the order code, e.g. PO-1A2B3C
 *   c) the vendor has exactly one open order
 *   otherwise it goes to the admin's "WhatsApp Inbox" in the app.
 */
const crypto = require('crypto');
const path = require('path');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getStorage, getDownloadURL } = require('firebase-admin/storage');
const { getAuth } = require('firebase-admin/auth');
const nodemailer = require('nodemailer');
const { setGlobalOptions, logger } = require('firebase-functions/v2');
const { onDocumentUpdated } = require('firebase-functions/v2/firestore');
const { onRequest, onCall, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret, defineString } = require('firebase-functions/params');

// Keep the same region as the app (src/firebase.js) and close to your Firestore location.
const REGION = 'asia-south1';
setGlobalOptions({ region: REGION, maxInstances: 10 });

initializeApp();
const db = getFirestore();

// ---------- configuration ----------
const WA_TOKEN = defineSecret('WHATSAPP_TOKEN'); // permanent System User access token
const WA_APP_SECRET = defineSecret('WHATSAPP_APP_SECRET'); // Meta app secret (verifies webhook signatures)
const WA_VERIFY_TOKEN = defineSecret('WHATSAPP_VERIFY_TOKEN'); // any random string you choose
const PHONE_NUMBER_ID = defineString('WHATSAPP_PHONE_NUMBER_ID', { default: '' });
const TEMPLATE = defineString('WHATSAPP_TEMPLATE', { default: 'purchase_order' });
const TEMPLATE_LANG = defineString('WHATSAPP_TEMPLATE_LANG', { default: 'en' });
const BUSINESS_NAME = defineString('BUSINESS_NAME', { default: 'Expense Manager' });
const GRAPH_VERSION = defineString('GRAPH_VERSION', { default: 'v24.0' });
const DEFAULT_CC = defineString('DEFAULT_COUNTRY_CODE', { default: '91' });

const OPEN = ['approved', 'processing', 'processed'];
const CAT = { home: 'Home', farm: 'Farm', child: 'Child', other: 'Other' };
const SUB = { education: 'Education', hospital: 'Hospital', games: 'Games', purchase: 'Purchase' };
const catText = (e) => (CAT[e.category] || 'Other') + (SUB[e.subType] ? ` - ${SUB[e.subType]}` : '');
const STATUS_RANK = { sent: 1, delivered: 2, read: 3 };
const MAX_BYTES = 10 * 1024 * 1024;

// ---------- helpers ----------
function toWaPhone(p) {
  let d = String(p || '').replace(/\D/g, '').replace(/^0+/, '');
  if (d.length === 10) d = DEFAULT_CC.value() + d;
  return d.length >= 11 ? d : '';
}
const orderCodeFor = (id) => 'PO-' + id.slice(0, 6).toUpperCase();
// Template parameters may not contain newlines/tabs or 4+ spaces
const clean = (s) => String(s ?? '').replace(/[\n\t\r]+/g, ' ').replace(/ {4,}/g, '   ').slice(0, 500) || '-';

async function graph(pathPart, init = {}) {
  const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION.value()}/${pathPart}`, {
    ...init,
    headers: { Authorization: `Bearer ${WA_TOKEN.value()}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error?.message || `WhatsApp API error ${res.status}`);
  return json;
}

const waSend = (payload) =>
  graph(`${PHONE_NUMBER_ID.value()}/messages`, {
    method: 'POST',
    body: JSON.stringify({ messaging_product: 'whatsapp', ...payload }),
  });

const waText = (to, body, replyTo) =>
  waSend({ to, type: 'text', text: { body }, ...(replyTo ? { context: { message_id: replyTo } } : {}) }).catch((e) =>
    logger.warn('WhatsApp reply failed', e.message)
  );

async function downloadMedia(mediaId) {
  const meta = await graph(mediaId); // { url, mime_type, file_size }
  if (meta.file_size && meta.file_size > MAX_BYTES) throw new Error('File larger than 10 MB');
  const res = await fetch(meta.url, { headers: { Authorization: `Bearer ${WA_TOKEN.value()}` } });
  if (!res.ok) throw new Error(`Media download failed (${res.status})`);
  return { buf: Buffer.from(await res.arrayBuffer()), mime: meta.mime_type };
}

async function saveFile(filePath, buf, contentType) {
  const file = getStorage().bucket().file(filePath);
  await file.save(buf, { contentType, resumable: false });
  return getDownloadURL(file);
}

const extFor = (mime, filename) =>
  mime === 'application/pdf' ? 'pdf' : (filename && path.extname(filename).slice(1)) || mime.split('/')[1]?.split(';')[0] || 'jpg';

async function attachBill(expenseId, { id, url, filePath, mime, name, vendorId, vendorName, waMessageId, note }) {
  const at = Date.now();
  await db.doc(`expenses/${expenseId}`).update({
    bills: FieldValue.arrayUnion({
      id,
      url,
      path: filePath,
      name,
      contentType: mime,
      type: mime === 'application/pdf' ? 'pdf' : 'image',
      uploadedBy: `vendor:${vendorId}`,
      uploadedByName: `${vendorName} (WhatsApp)`,
      role: 'vendor',
      source: 'whatsapp',
      waMessageId: waMessageId || null,
      at,
    }),
    updatedAt: FieldValue.serverTimestamp(),
    history: FieldValue.arrayUnion({
      action: 'Bill received from vendor on WhatsApp',
      by: `vendor:${vendorId}`,
      byName: vendorName,
      role: 'vendor',
      at,
      ...(note ? { note } : {}),
    }),
  });
}

// ---------- send purchase order ----------
async function sendOrder(expenseId, e, by, { rethrow = false } = {}) {
  const ref = db.doc(`expenses/${expenseId}`);
  const vSnap = e.vendorId ? await db.doc(`vendors/${e.vendorId}`).get() : null;
  const v = vSnap && vSnap.exists ? vSnap.data() : null;
  const to = v ? v.waPhone || toWaPhone(v.whatsapp || v.phone) : '';
  const orderCode = e.orderCode || orderCodeFor(expenseId);

  if (!v || !to || v.whatsappEnabled === false) {
    const reason = !e.vendorId ? 'No vendor on this request' : !v ? 'Vendor not found' : !to ? 'Vendor has no valid WhatsApp number' : 'WhatsApp is turned off for this vendor';
    await ref.update({ orderCode, whatsapp: { status: 'skipped', reason, at: Date.now() } });
    if (rethrow) throw new HttpsError('failed-precondition', reason);
    return;
  }

  try {
    // Fertilizer / insecticide orders: vendor gets items and quantities only, no prices
    const hidePrices = e.category === 'farm' && ['fertilizer', 'insecticide'].includes(e.subType);
    const amount = hidePrices || !(Number(e.amount) > 0) ? 'As per your bill' : Number(e.amount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
    const params = [v.name, orderCode, BUSINESS_NAME.value(), e.title, amount, catText(e)];
    const out = await waSend({
      to,
      type: 'template',
      template: {
        name: TEMPLATE.value(),
        language: { code: TEMPLATE_LANG.value() },
        components: [{ type: 'body', parameters: params.map((t) => ({ type: 'text', text: clean(t) })) }],
      },
    });
    await ref.update({
      orderCode,
      whatsapp: { status: 'sent', messageId: out.messages[0].id, to, sentAt: Date.now(), sentBy: by.name },
      history: FieldValue.arrayUnion({
        action: `Purchase order ${orderCode} sent to ${v.name} on WhatsApp`,
        by: by.id,
        byName: by.name,
        role: by.role,
        at: Date.now(),
      }),
    });
  } catch (err) {
    logger.error('WhatsApp send failed', err);
    await ref.update({ orderCode, whatsapp: { status: 'failed', error: err.message, to, at: Date.now() } });
    if (rethrow) throw new HttpsError('internal', `WhatsApp send failed: ${err.message}`);
  }
}

// 1) Automatic: admin approved → order goes to vendor
exports.onExpenseApproved = onDocumentUpdated({ document: 'expenses/{id}', secrets: [WA_TOKEN] }, async (event) => {
  const before = event.data.before.data();
  const after = event.data.after.data();
  if (!before || !after || !['pending', 'info_requested'].includes(before.status) || after.status !== 'approved') return;
  if (after.whatsapp?.messageId) return; // already sent (retry safety)
  const last = (after.history || []).slice(-1)[0] || {};
  await sendOrder(event.params.id, after, { id: last.by || 'system', name: last.byName || 'Admin', role: 'admin' });
});

// ---------- webhook: incoming messages + delivery status ----------
async function findExpense(vendorId, msg, caption) {
  // a) reply to our order message
  if (msg.context?.id) {
    const q = await db.collection('expenses').where('whatsapp.messageId', '==', msg.context.id).limit(1).get();
    if (!q.empty) return { doc: q.docs[0], candidates: [] };
  }
  // b) order code in caption
  const m = String(caption || '').toUpperCase().match(/PO-[A-Z0-9]{6}/);
  if (m) {
    const q = await db.collection('expenses').where('orderCode', '==', m[0]).limit(5).get();
    const d = q.docs.find((x) => x.data().vendorId === vendorId);
    if (d) return { doc: d, candidates: [] };
  }
  // c) single open order for this vendor
  const q = await db.collection('expenses').where('vendorId', '==', vendorId).get();
  const open = q.docs.filter((d) => OPEN.includes(d.data().status));
  if (open.length === 1) return { doc: open[0], candidates: [] };
  return { doc: null, candidates: open.map((d) => d.id) };
}

async function handleStatus(st) {
  const q = await db.collection('expenses').where('whatsapp.messageId', '==', st.id).limit(1).get();
  if (q.empty) return;
  const doc = q.docs[0];
  const cur = doc.data().whatsapp || {};
  if (st.status === 'failed') {
    await doc.ref.update({
      'whatsapp.status': 'failed',
      'whatsapp.error': st.errors?.[0]?.title || st.errors?.[0]?.message || 'Delivery failed',
    });
  } else if ((STATUS_RANK[st.status] || 0) > (STATUS_RANK[cur.status] || 0)) {
    await doc.ref.update({ 'whatsapp.status': st.status, [`whatsapp.${st.status}At`]: Number(st.timestamp) * 1000 });
  }
}

async function handleMessage(msg, contacts) {
  // De-duplicate (Meta may deliver the same webhook more than once)
  try {
    await db.doc(`waMessages/${msg.id}`).create({ at: Date.now(), from: msg.from, type: msg.type });
  } catch (e) {
    return; // already processed
  }

  const from = msg.from;
  const vq = await db.collection('vendors').where('waPhone', '==', from).limit(1).get();
  if (vq.empty) {
    logger.info('Message from unknown number', from);
    return;
  }
  const vendorId = vq.docs[0].id;
  const vendor = vq.docs[0].data();
  const media = msg.type === 'image' ? msg.image : msg.type === 'document' ? msg.document : null;

  if (!media) {
    await waText(from, 'Thank you! To send a bill, please *reply* to the purchase order message with a photo or PDF of the bill.');
    return;
  }

  const caption = media.caption || '';
  const { buf, mime } = await downloadMedia(media.id);
  if (!(mime.startsWith('image/') || mime === 'application/pdf')) {
    await waText(from, 'Sorry, only photos or PDF bills are accepted.', msg.id);
    return;
  }

  const ext = extFor(mime, media.filename);
  const id = `wa_${Date.now()}`;
  const name = media.filename || `whatsapp_bill.${ext}`;
  const { doc, candidates } = await findExpense(vendorId, msg, caption);

  if (doc) {
    const filePath = `bills/${doc.id}/${id}.${ext}`;
    const url = await saveFile(filePath, buf, mime);
    await attachBill(doc.id, { id, url, filePath, mime, name, vendorId, vendorName: vendor.name, waMessageId: msg.id, note: caption });
    const code = doc.data().orderCode || orderCodeFor(doc.id);
    await waText(from, `✅ Bill received for order ${code}. Thank you!`, msg.id);
  } else {
    const filePath = `whatsapp-inbox/${id}.${ext}`;
    const url = await saveFile(filePath, buf, mime);
    await db.collection('whatsappInbox').add({
      status: 'unassigned',
      vendorId,
      vendorName: vendor.name,
      from,
      senderName: contacts?.[0]?.profile?.name || '',
      caption,
      name,
      path: filePath,
      url,
      contentType: mime,
      type: mime === 'application/pdf' ? 'pdf' : 'image',
      waMessageId: msg.id,
      candidates,
      createdAt: FieldValue.serverTimestamp(),
    });
    await waText(
      from,
      'We received your bill. As you have more than one open order, our team will match it. ' +
        'Next time, please reply to the order message or write the order number (e.g. PO-1A2B3C) in the caption.',
      msg.id
    );
  }
}

// 2) Webhook URL to paste into Meta App → WhatsApp → Configuration
exports.whatsappWebhook = onRequest({ secrets: [WA_TOKEN, WA_APP_SECRET, WA_VERIFY_TOKEN] }, async (req, res) => {
  // Verification handshake when you save the webhook in Meta
  if (req.method === 'GET') {
    if (req.query['hub.mode'] === 'subscribe' && req.query['hub.verify_token'] === WA_VERIFY_TOKEN.value()) {
      res.status(200).send(req.query['hub.challenge']);
    } else res.sendStatus(403);
    return;
  }
  if (req.method !== 'POST') {
    res.sendStatus(405);
    return;
  }

  // Reject anything not signed by Meta
  const sig = req.get('x-hub-signature-256') || '';
  const expected = 'sha256=' + crypto.createHmac('sha256', WA_APP_SECRET.value()).update(req.rawBody).digest('hex');
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    res.sendStatus(401);
    return;
  }

  try {
    for (const entry of req.body.entry || []) {
      for (const change of entry.changes || []) {
        const v = change.value || {};
        for (const st of v.statuses || []) await handleStatus(st);
        for (const msg of v.messages || []) {
          await handleMessage(msg, v.contacts).catch((e) => logger.error('Message handling failed', e));
        }
      }
    }
  } catch (e) {
    logger.error('Webhook error', e);
  }
  res.sendStatus(200); // always 200 so Meta doesn't keep retrying
});

// ---------- callables used by the app ----------
async function caller(req) {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Please log in.');
  const s = await db.doc(`users/${req.auth.uid}`).get();
  const u = s.data();
  if (!u || u.status !== 'approved') throw new HttpsError('permission-denied', 'Account not approved.');
  return { id: s.id, ...u };
}

// 3) (Re)send order: admin, or the supervisor assigned to the expense
exports.resendVendorWhatsApp = onCall({ secrets: [WA_TOKEN] }, async (req) => {
  const me = await caller(req);
  const expenseId = req.data?.expenseId;
  const s = expenseId ? await db.doc(`expenses/${expenseId}`).get() : null;
  if (!s || !s.exists) throw new HttpsError('not-found', 'Expense not found.');
  const e = s.data();
  if (!(me.role === 'admin' || (me.role === 'supervisor' && e.supervisorId === me.id)))
    throw new HttpsError('permission-denied', 'Not allowed.');
  if (!OPEN.includes(e.status)) throw new HttpsError('failed-precondition', 'Only approved, open orders can be sent.');
  await sendOrder(expenseId, e, me, { rethrow: true });
  return { ok: true };
});

// 4) Admin: attach an unmatched WhatsApp bill to an expense (or discard it when expenseId is null)
exports.resolveInboxBill = onCall(async (req) => {
  const me = await caller(req);
  if (me.role !== 'admin') throw new HttpsError('permission-denied', 'Admin only.');
  const { inboxId, expenseId } = req.data || {};
  const ib = db.doc(`whatsappInbox/${inboxId}`);
  const s = await ib.get();
  if (!s.exists || s.data().status !== 'unassigned') throw new HttpsError('not-found', 'Item already handled.');
  const item = s.data();
  const bucket = getStorage().bucket();
  const src = bucket.file(item.path);

  if (!expenseId) {
    await src.delete().catch(() => {});
    await ib.update({ status: 'discarded', resolvedBy: me.id, resolvedAt: Date.now() });
    return { ok: true };
  }

  const es = await db.doc(`expenses/${expenseId}`).get();
  if (!es.exists) throw new HttpsError('not-found', 'Expense not found.');
  const filePath = `bills/${expenseId}/${path.basename(item.path)}`;
  const dest = bucket.file(filePath);
  await src.copy(dest);
  await src.delete().catch(() => {});
  const url = await getDownloadURL(dest);
  await attachBill(expenseId, {
    id: path.basename(item.path, path.extname(item.path)),
    url,
    filePath,
    mime: item.contentType,
    name: item.name,
    vendorId: item.vendorId,
    vendorName: item.vendorName,
    waMessageId: item.waMessageId,
    note: `Matched by ${me.name}${item.caption ? ' · ' + item.caption : ''}`,
  });
  await ib.update({ status: 'assigned', expenseId, resolvedBy: me.id, resolvedAt: Date.now() });
  return { ok: true };
});

// ======================================================================
// Email verification with a 6-digit code (OTP)
//   sendEmailOtp   → emails a code to the signed-in user (valid 10 min, 1/min)
//   verifyEmailOtp → checks the code (max 5 tries) and marks the email verified
// Email is sent through your own mailbox via SMTP (e.g. Gmail + App Password).
// ======================================================================
const SMTP_PASS = defineSecret('SMTP_PASS');
const SMTP_USER = defineString('SMTP_USER', { default: '' });
const SMTP_HOST = defineString('SMTP_HOST', { default: 'smtp.gmail.com' });
const SMTP_PORT = defineString('SMTP_PORT', { default: '465' });
const MAIL_FROM_NAME = defineString('MAIL_FROM_NAME', { default: 'Expense Manager' });

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_RESEND_MS = 60 * 1000;
const OTP_MAX_TRIES = 5;
const hashOtp = (uid, code) => crypto.createHash('sha256').update(`${uid}:${code}`).digest('hex');
const maskEmail = (e) => e.replace(/^(.{2}).*(@.*)$/, (m, a, b) => `${a}***${b}`);

exports.sendEmailOtp = onCall({ secrets: [SMTP_PASS] }, async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Please log in.');
  const uid = req.auth.uid;
  const email = req.auth.token.email;
  if (!email) throw new HttpsError('failed-precondition', 'Your account has no email address.');
  if (req.auth.token.email_verified) return { ok: true, alreadyVerified: true };
  if (!SMTP_USER.value()) throw new HttpsError('failed-precondition', 'Email sending is not configured yet (SMTP_USER).');

  const ref = db.doc(`emailOtps/${uid}`);
  const snap = await ref.get();
  const now = Date.now();
  if (snap.exists && now - snap.data().sentAt < OTP_RESEND_MS) {
    const wait = Math.ceil((OTP_RESEND_MS - (now - snap.data().sentAt)) / 1000);
    throw new HttpsError('resource-exhausted', `Please wait ${wait}s before requesting a new code.`);
  }

  const code = String(crypto.randomInt(100000, 1000000));
  await ref.set({ hash: hashOtp(uid, code), expiresAt: now + OTP_TTL_MS, attempts: 0, sentAt: now });

  const port = Number(SMTP_PORT.value());
  const transport = nodemailer.createTransport({
    host: SMTP_HOST.value(),
    port,
    secure: port === 465,
    auth: { user: SMTP_USER.value(), pass: SMTP_PASS.value() },
  });
  try {
    await transport.sendMail({
      from: `"${MAIL_FROM_NAME.value()}" <${SMTP_USER.value()}>`,
      to: email,
      subject: `${code} is your verification code`,
      text: `Your ${MAIL_FROM_NAME.value()} verification code is ${code}. It expires in 10 minutes. If you didn't request this, ignore this email.`,
      html: `<div style="font-family:Arial,sans-serif;max-width:420px;margin:auto;padding:24px">
        <h2 style="color:#1B7F5A;margin:0 0 12px">${MAIL_FROM_NAME.value()}</h2>
        <p>Your verification code is:</p>
        <p style="font-size:32px;font-weight:bold;letter-spacing:8px;margin:16px 0">${code}</p>
        <p style="color:#666">It expires in 10 minutes. If you didn't request this, you can ignore this email.</p></div>`,
    });
  } catch (e) {
    logger.error('OTP email failed', e);
    await ref.delete().catch(() => {});
    throw new HttpsError('internal', 'Could not send the email. Please try again later.');
  }
  return { ok: true, email: maskEmail(email) };
});

exports.verifyEmailOtp = onCall(async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Please log in.');
  const uid = req.auth.uid;
  const code = String(req.data?.code || '').trim();
  if (!/^\d{6}$/.test(code)) throw new HttpsError('invalid-argument', 'Enter the 6-digit code.');

  const ref = db.doc(`emailOtps/${uid}`);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError('failed-precondition', 'No active code. Tap "Send code" to get a new one.');
  const d = snap.data();
  if (Date.now() > d.expiresAt) {
    await ref.delete();
    throw new HttpsError('deadline-exceeded', 'This code has expired. Request a new one.');
  }
  if (d.attempts >= OTP_MAX_TRIES) {
    await ref.delete();
    throw new HttpsError('resource-exhausted', 'Too many wrong attempts. Request a new code.');
  }
  const ok = crypto.timingSafeEqual(Buffer.from(hashOtp(uid, code)), Buffer.from(d.hash));
  if (!ok) {
    const left = OTP_MAX_TRIES - d.attempts - 1;
    await ref.update({ attempts: FieldValue.increment(1) });
    throw new HttpsError('invalid-argument', left > 0 ? `Incorrect code. ${left} attempt${left === 1 ? '' : 's'} left.` : 'Incorrect code. Request a new one.');
  }

  await getAuth().updateUser(uid, { emailVerified: true });
  await ref.delete();
  const userRef = db.doc(`users/${uid}`);
  if ((await userRef.get()).exists) await userRef.update({ emailVerified: true, emailVerifiedAt: Date.now() });
  return { ok: true };
});

// ======================================================================
// Forgot password with a 6-digit email code
//   requestPasswordResetOtp → emails a code (works while logged out)
//   resetPasswordWithOtp    → checks the code and sets the new password
// Never reveals whether an email has an account.
// ======================================================================
const resetKey = (email) => crypto.createHash('sha256').update(email).digest('hex');

async function sendCodeEmail(to, code, subject, intro) {
  const port = Number(SMTP_PORT.value());
  const transport = nodemailer.createTransport({
    host: SMTP_HOST.value(),
    port,
    secure: port === 465,
    auth: { user: SMTP_USER.value(), pass: SMTP_PASS.value() },
  });
  await transport.sendMail({
    from: `"${MAIL_FROM_NAME.value()}" <${SMTP_USER.value()}>`,
    to,
    subject,
    text: `${intro} ${code}. It expires in 10 minutes. If you didn't request this, ignore this email.`,
    html: `<div style="font-family:Arial,sans-serif;max-width:420px;margin:auto;padding:24px">
      <h2 style="color:#1B7F5A;margin:0 0 12px">${MAIL_FROM_NAME.value()}</h2>
      <p>${intro}</p>
      <p style="font-size:32px;font-weight:bold;letter-spacing:8px;margin:16px 0">${code}</p>
      <p style="color:#666">It expires in 10 minutes. If you didn't request this, you can ignore this email; your password stays the same.</p></div>`,
  });
}

exports.requestPasswordResetOtp = onCall({ secrets: [SMTP_PASS] }, async (req) => {
  const email = String(req.data?.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpsError('invalid-argument', 'Enter a valid email address.');
  if (!SMTP_USER.value()) throw new HttpsError('failed-precondition', 'Email sending is not configured yet. Use the reset link instead.');

  let user;
  try {
    user = await getAuth().getUserByEmail(email);
  } catch (e) {
    return { ok: true }; // same answer whether or not the account exists
  }

  const ref = db.doc(`passwordResetOtps/${resetKey(email)}`);
  const snap = await ref.get();
  const now = Date.now();
  if (snap.exists && now - snap.data().sentAt < OTP_RESEND_MS) {
    const wait = Math.ceil((OTP_RESEND_MS - (now - snap.data().sentAt)) / 1000);
    throw new HttpsError('resource-exhausted', `Please wait ${wait}s before requesting a new code.`);
  }
  const code = String(crypto.randomInt(100000, 1000000));
  await ref.set({ uid: user.uid, hash: hashOtp(user.uid, code), expiresAt: now + OTP_TTL_MS, attempts: 0, sentAt: now });
  try {
    await sendCodeEmail(email, code, `${code} is your password reset code`, 'Your password reset code is:');
  } catch (e) {
    logger.error('Reset email failed', e);
    await ref.delete().catch(() => {});
    throw new HttpsError('internal', 'Could not send the email. Please try again later or use the reset link.');
  }
  return { ok: true };
});

exports.resetPasswordWithOtp = onCall(async (req) => {
  const email = String(req.data?.email || '').trim().toLowerCase();
  const code = String(req.data?.code || '').trim();
  const newPassword = String(req.data?.newPassword || '');
  if (!/^\d{6}$/.test(code)) throw new HttpsError('invalid-argument', 'Enter the 6-digit code.');
  if (newPassword.length < 6) throw new HttpsError('invalid-argument', 'Password must be at least 6 characters.');

  const ref = db.doc(`passwordResetOtps/${resetKey(email)}`);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError('failed-precondition', 'No active code for this email. Request a new one.');
  const d = snap.data();
  if (Date.now() > d.expiresAt) {
    await ref.delete();
    throw new HttpsError('deadline-exceeded', 'This code has expired. Request a new one.');
  }
  if (d.attempts >= OTP_MAX_TRIES) {
    await ref.delete();
    throw new HttpsError('resource-exhausted', 'Too many wrong attempts. Request a new code.');
  }
  const ok = crypto.timingSafeEqual(Buffer.from(hashOtp(d.uid, code)), Buffer.from(d.hash));
  if (!ok) {
    const left = OTP_MAX_TRIES - d.attempts - 1;
    await ref.update({ attempts: FieldValue.increment(1) });
    throw new HttpsError('invalid-argument', left > 0 ? `Incorrect code. ${left} attempt${left === 1 ? '' : 's'} left.` : 'Incorrect code. Request a new one.');
  }

  // The code proves they own the mailbox, so the email also counts as verified
  await getAuth().updateUser(d.uid, { password: newPassword, emailVerified: true });
  await getAuth().revokeRefreshTokens(d.uid); // sign out other devices
  await ref.delete();
  const userRef = db.doc(`users/${d.uid}`);
  if ((await userRef.get()).exists) await userRef.update({ emailVerified: true });
  return { ok: true };
});

// ---------- Sign in with a code sent by email (no password) ----------
// 1) requestLoginOtp(email) emails a 6-digit code. 2) loginWithOtp(email, code) returns a
// Firebase custom token; the app signs in with it. Needs the functions' service account to
// have the "Service Account Token Creator" role (see README).
exports.requestLoginOtp = onCall({ secrets: [SMTP_PASS] }, async (req) => {
  const email = String(req.data?.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpsError('invalid-argument', 'Enter a valid email address.');
  if (!SMTP_USER.value()) throw new HttpsError('failed-precondition', 'Email sending is not set up yet. Log in with your password.');
  let user;
  try {
    user = await getAuth().getUserByEmail(email);
  } catch (e) {
    return { ok: true }; // same answer whether or not the account exists
  }
  if (user.disabled) return { ok: true };
  const ref = db.doc(`loginOtps/${resetKey(email)}`);
  const snap = await ref.get();
  const now = Date.now();
  if (snap.exists && now - snap.data().sentAt < OTP_RESEND_MS) {
    const wait = Math.ceil((OTP_RESEND_MS - (now - snap.data().sentAt)) / 1000);
    throw new HttpsError('resource-exhausted', `Please wait ${wait}s before requesting a new code.`);
  }
  const code = String(crypto.randomInt(100000, 1000000));
  await ref.set({ uid: user.uid, hash: hashOtp(user.uid, code), expiresAt: now + OTP_TTL_MS, attempts: 0, sentAt: now });
  try {
    await sendCodeEmail(email, code, `${code} is your login code`, 'Your login code is:');
  } catch (e) {
    logger.error('Login code email failed', e);
    await ref.delete().catch(() => {});
    throw new HttpsError('internal', 'Could not send the email. Please try again later or log in with your password.');
  }
  return { ok: true };
});

exports.loginWithOtp = onCall(async (req) => {
  const email = String(req.data?.email || '').trim().toLowerCase();
  const code = String(req.data?.code || '').trim();
  if (!/^\d{6}$/.test(code)) throw new HttpsError('invalid-argument', 'Enter the 6-digit code.');
  const ref = db.doc(`loginOtps/${resetKey(email)}`);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError('failed-precondition', 'No active code for this email. Request a new one.');
  const d = snap.data();
  if (Date.now() > d.expiresAt) {
    await ref.delete();
    throw new HttpsError('deadline-exceeded', 'This code has expired. Request a new one.');
  }
  if (d.attempts >= OTP_MAX_TRIES) {
    await ref.delete();
    throw new HttpsError('resource-exhausted', 'Too many wrong attempts. Request a new code.');
  }
  const ok = crypto.timingSafeEqual(Buffer.from(hashOtp(d.uid, code)), Buffer.from(d.hash));
  if (!ok) {
    const left = OTP_MAX_TRIES - d.attempts - 1;
    await ref.update({ attempts: FieldValue.increment(1) });
    throw new HttpsError('invalid-argument', left > 0 ? `Incorrect code. ${left} attempt${left === 1 ? '' : 's'} left.` : 'Incorrect code. Request a new one.');
  }
  await ref.delete();
  await getAuth().updateUser(d.uid, { emailVerified: true }); // the code proves they own the mailbox
  try {
    const token = await getAuth().createCustomToken(d.uid);
    return { token };
  } catch (e) {
    logger.error('createCustomToken failed: grant the Service Account Token Creator role', e);
    throw new HttpsError('failed-precondition', 'Code login is not fully set up on the server yet. Log in with your password.');
  }
});
