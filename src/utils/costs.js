// Cost analysis: cost items (one-time / monthly / yearly) with an amount per location,
// totalled over a chosen number of months.

export const FREQS = [
  { key: 'once', label: 'One-time', short: 'one-time' },
  { key: 'monthly', label: 'Monthly', short: 'monthly' },
  { key: 'yearly', label: 'Yearly', short: 'yearly' },
];
const it = (name, freq, calc = false) => ({ name, freq, calc });
export const COST_TEMPLATES = [
  { name: 'Setup (one-time)', icon: 'construct', color: '#6D4C41', items: [it('Shed / construction', 'once'), it('Electricity connection', 'once'), it('Deposit / advance', 'once'), it('Renovation', 'once'), it('Registration & legal', 'once')] },
  { name: 'Running costs', icon: 'refresh', color: '#C0392B', items: [it('Rent', 'monthly'), it('Labour', 'monthly', true), it('Electricity', 'monthly'), it('Water', 'monthly'), it('Security', 'monthly'), it('Maintenance', 'yearly')] },
  { name: 'Transport', icon: 'car', color: '#2D6CDF', items: [it('Raw material transport', 'monthly'), it('Finished goods transport', 'monthly')] },
  { name: 'Taxes & fees', icon: 'document-text', color: '#B8860B', items: [it('Property tax', 'yearly'), it('Licences', 'yearly')] },
];

// a value is a number, or { q, r, d } for quantity × rate × days
export const valueAmount = (v) => {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v;
  if (typeof v === 'object') {
    const q = Number(v.q);
    const r = Number(v.r);
    const d = v.d === '' || v.d == null ? 1 : Number(v.d);
    return q > 0 && r > 0 ? Math.round(q * r * (d || 1)) : null;
  }
  const n = Number(v);
  return isNaN(n) ? null : n;
};
// money for one item over the period
export const overPeriod = (item, amount, months) => (amount == null ? null : item.freq === 'monthly' ? amount * months : item.freq === 'yearly' ? (amount * months) / 12 : amount);

// per option: one-time, per month (monthly + yearly/12), total over the period, missing values
export function costTotals(costGroups, options, costs, months = 12) {
  const items = (costGroups || []).flatMap((g) => (g.items || []).map((x) => ({ ...x, groupId: g.id })));
  const rows = options.map((o) => {
    let once = 0;
    let perMonth = 0;
    let total = 0;
    let missing = 0;
    items.forEach((x) => {
      const a = valueAmount(((costs || {})[o.id] || {})[x.id]);
      if (a == null) return missing++;
      if (x.freq === 'once') once += a;
      else perMonth += x.freq === 'monthly' ? a : a / 12;
      total += overPeriod(x, a, months);
    });
    return { id: o.id, name: o.name, once: Math.round(once), perMonth: Math.round(perMonth), total: Math.round(total), missing, count: items.length };
  });
  // fair comparison: if some costs are missing for a location, rank only on the costs entered for every location
  const common = items.filter((x) => options.every((o) => valueAmount(((costs || {})[o.id] || {})[x.id]) != null));
  const partial = rows.some((r) => r.missing) && options.length > 1;
  rows.forEach((r) => {
    r.compare = partial ? Math.round(common.reduce((t, x) => t + overPeriod(x, valueAmount(((costs || {})[r.id] || {})[x.id]), months), 0)) : r.total;
  });
  const ranked = [...rows].filter((r) => r.count && (!partial || common.length)).sort((a, b) => a.compare - b.compare);
  const min = ranked.length ? ranked[0].compare : 0;
  return { items, rows, ranked, min, partial, commonCount: common.length };
}
// per item: which option is cheapest (-1 if fewer than two values)
export function cheapestIndex(item, options, costs) {
  const vals = options.map((o) => valueAmount(((costs || {})[o.id] || {})[item.id]));
  const ok = vals.filter((v) => v != null);
  if (ok.length < 2) return -1;
  const m = Math.min(...ok);
  if (ok.every((v) => v === m)) return -1;
  return vals.indexOf(m);
}
// cost turned into points: cheapest = 100, others = cheapest / theirs × 100
export const costPoints = (total, min) => (total > 0 ? Math.round((min / total) * 100) : 0);
export const lakh = (n) => {
  const v = Math.abs(n);
  const s = v >= 1e7 ? (v / 1e7).toFixed(2).replace(/\.?0+$/, '') + 'Cr' : v >= 1e5 ? (v / 1e5).toFixed(1).replace(/\.0$/, '') + 'L' : v >= 1e3 ? Math.round(v / 1e3) + 'K' : String(Math.round(v));
  return (n < 0 ? '−' : '') + '₹' + s;
};
