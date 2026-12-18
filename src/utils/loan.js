// Loan maths for lend / borrow records.
// Interest accrues on the running balance between payments.
// Each payment clears accrued interest first, then principal.
import { diffDays, todayISO } from './format';

const r2 = (x) => Math.round(x * 100) / 100;
// Length of a period in days: month = 365/12, year = 365
const periodsBetween = (from, to, per) => diffDays(from, to) / (per === 'month' ? 365 / 12 : 365);

export function computeLoan(loan, asOf = todayISO()) {
  if (loan.interestType === 'emi' && loan.emiState) return computeEmiLoan(loan, asOf);
  const rate = loan.interestType === 'none' ? 0 : Number(loan.rate || 0) / 100;
  const end = loan.status === 'closed' && loan.closedOn ? loan.closedOn : asOf;
  let P = Number(loan.principal || 0); // principal outstanding
  let I = 0; // unpaid interest
  let interestTotal = 0;
  let paid = 0;
  let last = loan.startDate;

  const accrue = (to) => {
    if (to <= last) return;
    if (rate > 0) {
      const t = periodsBetween(last, to, loan.ratePer);
      const growth = loan.interestType === 'compound' ? (P + I) * (Math.pow(1 + rate, t) - 1) : P * rate * t;
      I += growth;
      interestTotal += growth;
    }
    last = to;
  };

  const payments = [...(loan.payments || [])]
    .filter((p) => p.date <= end)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.at || 0) - (b.at || 0));

  for (const p of payments) {
    accrue(p.date);
    let amt = Number(p.amount || 0);
    paid += amt;
    if (p.split) {
      // Recorded as interest + principal: each part reduces its own balance.
      // Interest paid beyond what has accrued is kept as advance interest (I goes below 0);
      // principal paid beyond the balance goes to the interest.
      I -= Number(p.interestPart || 0);
      const pp = Number(p.principalPart || 0);
      const toP = Math.min(P, pp);
      P -= toP;
      I -= pp - toP;
      continue;
    }
    const toInterest = Math.max(0, Math.min(I, amt));
    I -= toInterest;
    amt -= toInterest;
    P = Math.max(0, P - amt);
  }
  accrue(end);

  const outstanding = r2(Math.max(0, P + I));
  const overdue = loan.status === 'active' && !!loan.dueDate && asOf > loan.dueDate && outstanding > 0;
  return {
    principal: Number(loan.principal || 0),
    principalOutstanding: r2(P),
    interestAccrued: r2(interestTotal),
    interestOutstanding: r2(Math.max(0, I)),
    advanceInterest: r2(Math.max(0, -I)), // interest paid ahead of time
    interestPaid: r2(payments.reduce((t, p) => t + (p.split ? Number(p.interestPart || 0) : 0), 0)),
    paid: r2(paid),
    outstanding,
    days: Math.max(0, diffDays(loan.startDate, end)),
    overdue,
    overdueDays: overdue ? diffDays(loan.dueDate, asOf) : 0,
  };
}

export function rateText(loan) {
  if (loan.interestType === 'emi') return `EMI ${loan.repayment?.emiAmount ? '₹' + Number(loan.repayment.emiAmount).toLocaleString('en-IN') : ''}/month · ${loan.rate}% per year (reducing)`;
  if (loan.interestType === 'none' || !Number(loan.rate)) return 'No interest';
  const kind = loan.interestType === 'compound' ? 'compound' : 'simple';
  const base = `${loan.rate}% per ${loan.ratePer} (${kind})`;
  // Common Indian phrasing for private loans: "₹2 per ₹100 per month"
  return loan.ratePer === 'month' ? `${base} · ₹${loan.rate} per ₹100/month` : base;
}

// ======================================================================
// Monthly EMI (reducing balance), as banks calculate it
// ======================================================================
const mRate = (annualRate) => Number(annualRate || 0) / 1200;

// EMI for principal P over n months
export function emiFor(P, annualRate, n) {
  const r = mRate(annualRate);
  P = Number(P);
  n = Number(n);
  if (!(P > 0) || !(n > 0)) return 0;
  if (r === 0) return r2(P / n);
  const f = Math.pow(1 + r, n);
  return r2((P * r * f) / (f - 1));
}

// Months needed to clear P with a fixed EMI (Infinity if the EMI doesn't even cover the interest)
export function monthsFor(P, annualRate, emi) {
  const r = mRate(annualRate);
  P = Number(P);
  emi = Number(emi);
  if (!(P > 0)) return 0;
  if (!(emi > 0)) return Infinity;
  if (r === 0) return Math.ceil(P / emi - 0.01);
  if (emi <= P * r) return Infinity;
  return Math.ceil(-Math.log(1 - (P * r) / emi) / Math.log(1 + r) - 0.01); // ignore paise left over from rounding
}

// One month's interest on the outstanding principal
export const monthInterest = (outstanding, annualRate) => r2(Number(outstanding) * mRate(annualRate));

// Same day next month (clamped to month end, e.g. 31 → 30 Apr / 28 Feb)
export function nextDueDate(iso, emiDay) {
  const [y, m] = iso.split('-').map(Number);
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  const last = new Date(ny, nm, 0).getDate();
  const d = Math.min(Number(emiDay), last);
  return `${ny}-${String(nm).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

// First EMI date on/after a start date for a given day of month
export function firstDueDate(startISO, emiDay) {
  const [y, m, d] = startISO.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  const day = Math.min(Number(emiDay), last);
  const thisMonth = `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return day > d ? thisMonth : nextDueDate(thisMonth, emiDay);
}

// Apply one EMI (and optional extra prepayment) to the EMI state
export function applyEmi(state, annualRate, emi, { amount, extra = 0, dueDate, emiDay }) {
  const interest = monthInterest(state.outstanding, annualRate);
  const paid = Number(amount);
  const principalPart = r2(Math.max(0, paid - interest));
  const extraPaid = r2(Math.max(0, Number(extra) || 0));
  const outstanding = r2(Math.max(0, state.outstanding - principalPart - extraPaid));
  return {
    interest,
    principalPart,
    extraPaid,
    state: {
      outstanding,
      paidCount: (state.paidCount || 0) + 1,
      nextDueDate: nextDueDate(dueDate, emiDay),
      remainingMonths: monthsFor(outstanding, annualRate, emi),
      // interest not covered by a short payment is added to the balance
      ...(paid < interest ? { outstanding: r2(outstanding + (interest - paid)) } : {}),
    },
  };
}

// Missed EMI: that month's interest is added to the balance, due date moves on
export function applyMissed(state, annualRate, emi, { dueDate, emiDay }) {
  const interest = monthInterest(state.outstanding, annualRate);
  const outstanding = r2(state.outstanding + interest);
  return {
    interest,
    state: { ...state, outstanding, nextDueDate: nextDueDate(dueDate, emiDay), remainingMonths: monthsFor(outstanding, annualRate, emi) },
  };
}

function computeEmiLoan(loan, asOf) {
  const pays = loan.payments || [];
  const st = loan.emiState;
  const outstanding = loan.status === 'closed' ? 0 : r2(st.outstanding);
  const emiDue = loan.status === 'active' && st.outstanding > 0 && !!st.nextDueDate && asOf > st.nextDueDate;
  return {
    principal: Number(loan.principal || 0),
    principalOutstanding: outstanding,
    interestAccrued: r2(pays.reduce((s, p) => s + Number(p.interestPart || 0), 0)),
    interestOutstanding: 0,
    paid: r2(pays.reduce((s, p) => s + Number(p.amount || 0), 0)),
    outstanding,
    days: Math.max(0, diffDays(loan.startDate, asOf)),
    overdue: false,
    overdueDays: 0,
    emiDue, // a due date has passed and nobody has confirmed the EMI yet
  };
}
