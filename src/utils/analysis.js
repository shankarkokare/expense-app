// Location / option analysis: sub-activities (Labour analysis…) hold factors; each option gets a value per factor.
// Scores: every factor 0–1 (best = 1), weighted by importance → sub-activity score 0–100 → overall score.

export const FACTOR_KINDS = [
  { key: 'rating', label: 'Stars 1–5', icon: 'star-outline' },
  { key: 'number', label: 'Number', icon: 'calculator-outline' },
  { key: 'yesno', label: 'Yes / No', icon: 'checkmark-done-outline' },
  { key: 'text', label: 'Note only', icon: 'document-text-outline' },
];

const f = (name, kind, better = 'high', unit = '', weight = 3) => ({ name, kind, better, unit, weight });
// ready-made sub-activities with the usual factors (all can be changed)
export const SUB_TEMPLATES = [
  {
    name: 'Labour analysis',
    icon: 'people',
    color: '#E8710A',
    factors: [f('Labour available nearby', 'rating', 'high', '', 5), f('Daily wage', 'number', 'low', '₹/day', 4), f('Skilled workers available', 'rating', 'high', '', 4), f('Labour turnover / absentee risk', 'rating', 'low', '', 3), f('Housing for workers', 'yesno', 'high', '', 2)],
  },
  {
    name: 'Raw material analysis',
    icon: 'cube',
    color: '#1B7F5A',
    factors: [f('Distance to raw material', 'number', 'low', 'km', 5), f('Raw material price', 'number', 'low', '₹/unit', 5), f('Supply all year', 'rating', 'high', '', 4), f('Quality of raw material', 'rating', 'high', '', 4), f('Number of suppliers', 'number', 'high', '', 3)],
  },
  {
    name: 'Transport & logistics',
    icon: 'car',
    color: '#2D6CDF',
    factors: [f('Distance to highway', 'number', 'low', 'km', 4), f('Distance to market', 'number', 'low', 'km', 4), f('Road condition', 'rating', 'high', '', 3), f('Transport cost', 'number', 'low', '₹/trip', 4)],
  },
  {
    name: 'Utilities',
    icon: 'flash',
    color: '#D98A00',
    factors: [f('Power supply (hours/day)', 'number', 'high', 'hrs', 5), f('Electricity rate', 'number', 'low', '₹/unit', 4), f('Water available', 'rating', 'high', '', 4), f('Internet / phone network', 'rating', 'high', '', 2)],
  },
  {
    name: 'Land & cost',
    icon: 'map',
    color: '#6D4C41',
    factors: [f('Land / rent cost', 'number', 'low', '₹', 5), f('Area available', 'number', 'high', 'sq ft', 4), f('Room to expand', 'rating', 'high', '', 3), f('Clear papers / ownership', 'yesno', 'high', '', 5)],
  },
  {
    name: 'Approvals & risks',
    icon: 'shield-checkmark',
    color: '#C0392B',
    factors: [f('Permissions easy to get', 'rating', 'high', '', 4), f('Flood / natural risk', 'rating', 'low', '', 4), f('Local support', 'rating', 'high', '', 3), f('Government subsidy', 'yesno', 'high', '', 3)],
  },
];

const num = (v) => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v));
// 0–1 score of each option for one factor; null when there is no value / not scored
export function factorScores(factor, options, values) {
  const raw = options.map((o) => ((values || {})[o.id] || {})[factor.id]);
  if (factor.kind === 'text') return options.map(() => null);
  if (factor.kind === 'yesno') return raw.map((v) => (v === true || v === 'yes' ? (factor.better === 'low' ? 0 : 1) : v === false || v === 'no' ? (factor.better === 'low' ? 1 : 0) : null));
  if (factor.kind === 'rating') return raw.map((v) => (num(v) ? (factor.better === 'low' ? (5 - num(v)) / 4 : (num(v) - 1) / 4) : null));
  const ns = raw.map(num);
  const ok = ns.filter((v) => v != null);
  if (!ok.length) return options.map(() => null);
  const lo = Math.min(...ok);
  const hi = Math.max(...ok);
  return ns.map((v) => (v == null ? null : hi === lo ? 1 : factor.better === 'low' ? (hi - v) / (hi - lo) : (v - lo) / (hi - lo)));
}
// index of the best option for a factor (-1 if none or a tie for all)
export function bestIndex(factor, options, values) {
  const s = factorScores(factor, options, values);
  const ok = s.filter((v) => v != null);
  if (ok.length < 2) return -1;
  const top = Math.max(...ok);
  if (ok.every((v) => v === top)) return -1;
  return s.indexOf(top);
}
// sub-activity: score 0–100 per option, and how much is filled in
export function subScores(sub, options, values) {
  const facs = (sub.factors || []).filter((x) => x.kind !== 'text');
  const tw = facs.reduce((t, x) => t + (Number(x.weight) || 1), 0);
  return options.map((o, i) => {
    let s = 0;
    let filled = 0;
    facs.forEach((x) => {
      const v = factorScores(x, options, values)[i];
      if (v != null) {
        s += v * (Number(x.weight) || 1);
        filled++;
      }
    });
    return { id: o.id, score: tw ? Math.round((s / tw) * 100) : 0, filled, total: facs.length };
  });
}
// overall: sub-activity scores weighted by the sub-activity's importance
export function overall(subs, options, values) {
  const list = subs.filter((s) => (s.factors || []).some((x) => x.kind !== 'text'));
  const tw = list.reduce((t, s) => t + (Number(s.weight) || 3), 0);
  const per = list.map((s) => ({ sub: s, scores: subScores(s, options, values) }));
  const rows = options.map((o, i) => ({
    id: o.id,
    name: o.name,
    bySub: per.map((p) => p.scores[i].score),
    score: tw ? Math.round(per.reduce((t, p) => t + p.scores[i].score * (Number(p.sub.weight) || 3), 0) / tw) : 0,
    filled: per.reduce((t, p) => t + p.scores[i].filled, 0),
    total: per.reduce((t, p) => t + p.scores[i].total, 0),
  }));
  const ranked = [...rows].sort((a, b) => b.score - a.score);
  return { subs: list, rows, ranked };
}
export const showValue = (factor, v) => {
  if (v === '' || v == null) return '—';
  if (factor.kind === 'rating') return '★'.repeat(Number(v) || 0) || '—';
  if (factor.kind === 'yesno') return v === true || v === 'yes' ? 'Yes' : 'No';
  if (factor.kind === 'number') return `${Number(v).toLocaleString('en-IN')}${factor.unit ? ' ' + factor.unit : ''}`;
  return String(v);
};
