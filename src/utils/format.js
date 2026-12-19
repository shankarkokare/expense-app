import { CATEGORIES, SUBCATEGORIES } from '../theme';

export const CURRENCY = 'INR';

export function money(n) {
  const v = Number(n || 0);
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: CURRENCY,
      maximumFractionDigits: 2,
    }).format(v);
  } catch (e) {
    return '₹' + v.toFixed(2);
  }
}

// Money in a given currency: INR (₹) or AED (gold bought in the UAE)
export function moneyIn(n, cur = 'INR') {
  if (!cur || cur === 'INR') return money(n);
  const v = Number(n || 0);
  return `${cur} ${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

export function toDate(t) {
  if (!t) return null;
  if (typeof t.toDate === 'function') return t.toDate();
  return new Date(t);
}

export function fmtDate(t) {
  const d = toDate(t);
  if (!d || isNaN(d)) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function fmtDateTime(t) {
  const d = toDate(t);
  if (!d || isNaN(d)) return '—';
  return `${fmtDate(d)}, ${d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`;
}

// Date an expense counts toward (its expense date, else when it was created)
export function expDate(e) {
  if (e.expenseDate && /^\d{4}-\d{2}-\d{2}$/.test(e.expenseDate)) {
    const [y, m, d] = e.expenseDate.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  return toDate(e.createdAt) || new Date(0);
}

// ₹1.2k / ₹3.4L / ₹1.1Cr for chart labels
export function moneyShort(n) {
  const v = Number(n || 0);
  if (v >= 1e7) return '₹' + (v / 1e7).toFixed(1).replace(/\.0$/, '') + 'Cr';
  if (v >= 1e5) return '₹' + (v / 1e5).toFixed(1).replace(/\.0$/, '') + 'L';
  if (v >= 1e3) return '₹' + (v / 1e3).toFixed(1).replace(/\.0$/, '') + 'k';
  return '₹' + Math.round(v);
}

// WhatsApp format: country code + number, digits only (e.g. 919876543210). '' if invalid.
export const DEFAULT_COUNTRY_CODE = '91';
export function toWaPhone(p) {
  let d = String(p || '').replace(/\D/g, '').replace(/^0+/, '');
  if (d.length === 10) d = DEFAULT_COUNTRY_CODE + d;
  return d.length >= 11 && d.length <= 15 ? d : '';
}

const pad = (x) => String(x).padStart(2, '0');
const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayISO = () => toISO(new Date());

// ---------- date helpers for crops (YYYY-MM-DD, local time) ----------
export function isISODate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}
export function parseISODate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDaysISO(s, n) {
  const d = parseISODate(s);
  d.setDate(d.getDate() + Number(n));
  return toISO(d);
}
// whole days from a to b (b - a)
export function diffDays(a, b) {
  return Math.round((parseISODate(b) - parseISODate(a)) / 86400000);
}
export const fmtArea = (n, unit) => `${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })} ${unit || 'acres'}`;

export const catOf = (key) => CATEGORIES.find((c) => c.key === key) || CATEGORIES.find((c) => c.key === 'other');
export const subOf = (cat, key) => (SUBCATEGORIES[cat] || []).find((s) => s.key === key) || null;
// "Child · Education" / "Farm"
export const catLabel = (e) => {
  const sub = subOf(e.category, e.subType);
  const subLabel = e.subTypeLabel || (sub ? sub.label : '');
  return catOf(e.category).label + (subLabel ? ` · ${subLabel}` : '') + (e.fertilizerName ? ` (${e.fertilizerName})` : '');
};

// Expense name without the "Event name: " prefix older event expenses were saved with
export const expTitle = (e) => {
  const t = (e && e.title) || '';
  const ev = e && e.eventName;
  if (ev && t.toLowerCase().startsWith(ev.toLowerCase() + ':')) return t.slice(ev.length + 1).trim() || t;
  return t;
};

export const spentAmount = (e) =>
  ['review', 'processed', 'settled', 'paid', 'partial'].includes(e.status) && e.paidAmount != null ? Number(e.paidAmount) : Number(e.amount || 0);

export function friendlyAuthError(e) {
  const code = e?.code || '';
  if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found'))
    return 'Incorrect email or password.';
  if (code.includes('email-already-in-use')) return 'An account with this email already exists.';
  if (code.includes('invalid-email')) return 'Please enter a valid email address.';
  if (code.includes('weak-password')) return 'Password must be at least 6 characters.';
  if (code.includes('network')) return 'No internet connection. Please try again.';
  if (code.includes('too-many-requests')) return 'Too many attempts. Please wait and try again.';
  return e?.message || 'Something went wrong.';
}
