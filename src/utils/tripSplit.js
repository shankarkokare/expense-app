// Trip money: who paid, who owes, and the fewest payments to settle up.
export const r2 = (x) => Math.round(x * 100) / 100;

// share of one expense for each person: { personId: amount }
export function sharesOf(item) {
  const amt = Number(item.amount) || 0;
  const parts = (item.split && item.split.parts) || {};
  const mode = (item.split && item.split.mode) || 'equal';
  const ids = Object.keys(parts).filter((k) => Number(parts[k]) > 0);
  if (!ids.length || !amt) return {};
  if (mode === 'exact') return Object.fromEntries(ids.map((k) => [k, r2(Number(parts[k]))]));
  const weight = (k) => (mode === 'shares' ? Number(parts[k]) : 1);
  const tot = ids.reduce((t, k) => t + weight(k), 0);
  const out = {};
  let given = 0;
  ids.forEach((k, i) => {
    const v = i === ids.length - 1 ? r2(amt - given) : r2((amt * weight(k)) / tot);
    out[k] = v;
    given = r2(given + v);
  });
  return out;
}

// per person: paid, share, net (+ gets back, − owes)
export function balances(people, items) {
  const b = Object.fromEntries(people.map((p) => [p.id, { ...p, paid: 0, share: 0, net: 0 }]));
  items.forEach((it) => {
    const amt = Number(it.amount) || 0;
    if (it.kind === 'settle') {
      if (b[it.from]) b[it.from].paid = r2(b[it.from].paid + amt);
      if (b[it.to]) b[it.to].paid = r2(b[it.to].paid - amt);
      return;
    }
    if (b[it.paidBy]) b[it.paidBy].paid = r2(b[it.paidBy].paid + amt);
    const s = sharesOf(it);
    Object.keys(s).forEach((k) => b[k] && (b[k].share = r2(b[k].share + s[k])));
  });
  Object.values(b).forEach((x) => (x.net = r2(x.paid - x.share)));
  return people.map((p) => b[p.id]);
}

// fewest payments: biggest debtor pays biggest creditor, repeat
export function settleUp(bal) {
  const owe = bal.filter((x) => x.net < -0.5).map((x) => ({ ...x, left: -x.net })).sort((a, b) => b.left - a.left);
  const get = bal.filter((x) => x.net > 0.5).map((x) => ({ ...x, left: x.net })).sort((a, b) => b.left - a.left);
  const out = [];
  let i = 0;
  let j = 0;
  while (i < owe.length && j < get.length) {
    const m = r2(Math.min(owe[i].left, get[j].left));
    if (m >= 1) out.push({ from: owe[i].id, fromName: owe[i].name, to: get[j].id, toName: get[j].name, amount: Math.round(m) });
    owe[i].left = r2(owe[i].left - m);
    get[j].left = r2(get[j].left - m);
    if (owe[i].left < 0.5) i++;
    if (get[j].left < 0.5) j++;
  }
  return out;
}

export const tripSpent = (items) => r2(items.filter((i) => i.kind !== 'settle').reduce((t, i) => t + (Number(i.amount) || 0), 0));
