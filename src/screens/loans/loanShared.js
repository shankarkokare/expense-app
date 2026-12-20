import { daysTo } from '../events/planShared';

export const LOAN_TYPES = [
  { key: 'gold', label: 'Gold loan', icon: 'diamond', color: '#B8860B' },
  { key: 'home', label: 'Home loan', icon: 'home', color: '#2D6CDF' },
  { key: 'personal', label: 'Personal loan', icon: 'person', color: '#7B4DD6' },
  { key: 'vehicle', label: 'Vehicle loan', icon: 'car', color: '#E8710A' },
  { key: 'business', label: 'Business loan', icon: 'briefcase', color: '#0E7C9C' },
  { key: 'other', label: 'Other loan', icon: 'cash', color: '#6B7570' },
];
export const loanType = (k) => LOAN_TYPES.find((t) => t.key === k) || LOAN_TYPES[5];
export const PAY_KINDS = [
  { key: 'emi', label: 'EMI' },
  { key: 'interest', label: 'Interest only' },
  { key: 'prepay', label: 'Part payment' },
  { key: 'renewal', label: 'Renewal' },
];
export const mask = (n) => (n ? (String(n).length > 4 ? '•••• ' + String(n).slice(-4) : String(n)) : '');
// next EMI date from the EMI day of the month
export function nextEmi(day) {
  const d = Number(day);
  if (!d) return null;
  const t = new Date();
  let y = t.getFullYear();
  let m = t.getMonth();
  if (t.getDate() > d) m += 1;
  if (m > 11) {
    m = 0;
    y += 1;
  }
  const last = new Date(y, m + 1, 0).getDate();
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}
// what needs attention in the next 30 days
export function alertsOf(l) {
  if (l.status === 'closed') return [];
  const out = [];
  const add = (iso, label) => {
    const n = daysTo(iso);
    if (n == null || n > 30) return;
    out.push({ label, n, iso, c: n < 0 ? '#C0392B' : n <= 7 ? '#E8710A' : '#2D6CDF' });
  };
  if (l.renewalRequired && l.renewalDate) add(l.renewalDate, 'Renewal');
  if (l.interestDate) add(l.interestDate, 'Interest');
  if (Number(l.emi) > 0 && l.emiDay) add(nextEmi(l.emiDay), 'EMI');
  return out;
}
export const whenText = (n) => (n < 0 ? `${-n}d overdue` : n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n}d`);
