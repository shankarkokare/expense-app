// Share market & Pratima books: what each direction means and the totals
const r2 = (x) => Math.round(x * 100) / 100;

export const BOOKS = {
  share: {
    title: 'Share Market',
    icon: 'trending-up-outline',
    color: '#5E35B1',
    partyLabel: 'Broker / platform',
    partyPlaceholder: 'e.g. Zerodha, Groww',
    directions: [
      { key: 'out', label: 'Invested', icon: 'arrow-up-circle-outline' },
      { key: 'in', label: 'Withdrawn', icon: 'arrow-down-circle-outline' },
      { key: 'value', label: 'Current value', icon: 'pulse-outline' },
    ],
    empty: 'No entries yet. Record money you put into the share market.',
  },
  pratima: {
    title: 'Pratima',
    icon: 'person-circle-outline',
    color: '#C2185B',
    partyLabel: 'Purpose',
    partyPlaceholder: 'e.g. Household, Medical, Shopping',
    directions: [
      { key: 'out', label: 'Given', icon: 'arrow-up-circle-outline' },
      { key: 'in', label: 'Received back', icon: 'arrow-down-circle-outline' },
    ],
    empty: 'No entries yet. Record money given to Pratima.',
  },
};

export const PAY_MODES = ['Cash', 'UPI', 'Bank transfer', 'Cheque'];

// Newest first (date, then time saved)
export const sortEntries = (list) =>
  [...list].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

export function bookSummary(entries, monthPrefix) {
  const out = r2(entries.filter((e) => e.direction === 'out').reduce((t, e) => t + Number(e.amount || 0), 0));
  const inn = r2(entries.filter((e) => e.direction === 'in').reduce((t, e) => t + Number(e.amount || 0), 0));
  const latestValue = sortEntries(entries.filter((e) => e.direction === 'value'))[0] || null;
  const net = r2(out - inn);
  // Share market: gain = current value + withdrawn − invested
  const gain = latestValue ? r2(Number(latestValue.amount) + inn - out) : null;
  const monthOut = monthPrefix
    ? r2(entries.filter((e) => e.direction === 'out' && (e.date || '').startsWith(monthPrefix)).reduce((t, e) => t + Number(e.amount || 0), 0))
    : 0;
  return { out, in: inn, net, latestValue, gain, gainPct: latestValue && out > 0 ? r2((gain / out) * 100) : null, monthOut };
}

// Received funds: how much of each received entry is still unused.
// Used by: personal-expense payments that chose "Paid from received funds" (payments)
//      and expenses linked to it as their source of funds (uses).
export function receivedBalances(received, payments, uses = []) {
  const used = {};
  (payments || []).forEach((p) => {
    if (p.receivedId) used[p.receivedId] = (used[p.receivedId] || 0) + Number(p.amount || 0);
  });
  (uses || []).forEach((u) => {
    if (u.receivedId) used[u.receivedId] = (used[u.receivedId] || 0) + Number(u.amount || 0);
  });
  const out = {};
  (received || []).forEach((r) => {
    out[r.id] = r2(Number(r.amount || 0) - (used[r.id] || 0));
  });
  return out;
}

// Borrowed money can pay for things (it is a source of funds) but it is not income
export const isBorrowedFund = (r) => r.fundType === 'loan' || r.source === 'loan';
export const isIncome = (r) => !isBorrowedFund(r);

export function receivedSummary(received, payments, uses = []) {
  const total = r2((received || []).reduce((t, r) => t + Number(r.amount || 0), 0));
  const ids = new Set((received || []).map((r) => r.id));
  const used = r2(
    [...(payments || []), ...(uses || [])].filter((p) => p.receivedId && ids.has(p.receivedId)).reduce((t, p) => t + Number(p.amount || 0), 0)
  );
  return { total, used, balance: r2(total - used) };
}

// "Crop · Ramesh", "Salary · Infosys · March 2026"
export function receivedTitle(r) {
  const type = r.fundTypeLabel || '';
  if (r.fundType === 'salary') return ['Salary', r.company, r.month && r.year ? `${r.month} ${r.year}` : r.year || r.month].filter(Boolean).join(' · ');
  return [type, r.party].filter(Boolean).join(' · ') || 'Received';
}
