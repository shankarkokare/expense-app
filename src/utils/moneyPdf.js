import { translateHtml } from '../i18n';
// Summary PDFs for the Money sections (lent, borrowed, share market, gold, pocket money, received funds)
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { money, moneyIn, fmtDate, todayISO } from './format';
import { computeLoan } from './loan';
import { sortEntries, receivedTitle } from './moneyBooks';
import { holdingsOf } from './shares';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const r2 = (x) => Math.round(x * 100) / 100;
const sum = (l, f = (x) => Number(x.amount || 0)) => r2(l.reduce((t, x) => t + f(x), 0));

// doc: { title, subtitle, color, stats: [[label, value]], tables: [{ title, head: [...], rows: [[...]], right: [colIndexes] }] }
export function summaryHtml(doc, { preparedBy } = {}) {
  const color = doc.color || '#1B7F5A';
  const stats = (doc.stats || [])
    .map(([k, v]) => `<div class="stat"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div></div>`)
    .join('');
  const tables = (doc.tables || [])
    .filter((t) => t.rows.length)
    .map(
      (t) => `<h3>${esc(t.title)}</h3><table><thead><tr>${t.head.map((h, i) => `<th class="${(t.right || []).includes(i) ? 'r' : ''}">${esc(h)}</th>`).join('')}</tr></thead><tbody>${t.rows
        .map((r) => `<tr>${r.map((c, i) => `<td class="${(t.right || []).includes(i) ? 'r' : ''}">${esc(c)}</td>`).join('')}</tr>`)
        .join('')}</tbody>${t.total ? `<tfoot><tr>${t.total.map((c, i) => `<td class="${(t.right || []).includes(i) ? 'r' : ''}">${esc(c)}</td>`).join('')}</tr></tfoot>` : ''}</table>`
    )
    .join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/>
  <style>
    body{font-family:Helvetica,Arial,sans-serif;color:#1A1F1C;padding:26px;font-size:12px}
    .top{background:${color};color:#fff;border-radius:14px;padding:18px 20px;margin-bottom:16px}
    .top h1{margin:0;font-size:22px}.top .s{opacity:.85;margin-top:4px}
    .stats{display:flex;flex-wrap:wrap;margin:0 -5px 10px}
    .stat{flex:1;min-width:140px;margin:5px;border:1px solid #E3E9E6;border-radius:12px;padding:10px 12px}
    .stat .k{color:#6B7570;font-size:11px}.stat .v{font-size:17px;font-weight:700;margin-top:3px;color:${color}}
    h3{margin:18px 0 6px;font-size:14px;color:${color}}
    table{width:100%;border-collapse:collapse}
    th{background:#F3F6F4;text-align:left;padding:7px;font-size:11px;color:#4A544F}
    td{padding:7px;border-bottom:1px solid #EEF2F0;vertical-align:top}
    tfoot td{font-weight:700;border-top:2px solid #CFD8D3}
    .r{text-align:right}
    .foot{margin-top:22px;color:#8A938E;font-size:10px}
  </style></head><body>
  <div class="top"><h1>${esc(doc.title)}</h1><div class="s">${esc(doc.subtitle || '')}</div></div>
  <div class="stats">${stats}</div>
  ${tables}
  <div class="foot">Prepared ${esc(fmtDate(todayISO()))}${preparedBy ? ' by ' + esc(preparedBy) : ''} · My Family Manager</div>
  </body></html>`;
}

export async function shareSummaryPdf(doc, opts = {}) {
  const { uri } = await Print.printToFileAsync({ html: translateHtml(summaryHtml(doc, opts)) });
  const safe = String(doc.title || 'Summary').replace(/[^A-Za-z0-9 _-]/g, '').trim().replace(/\s+/g, '_') || 'Summary';
  let target = uri;
  try {
    target = `${FileSystem.cacheDirectory}${safe}_${todayISO()}.pdf`;
    await FileSystem.deleteAsync(target, { idempotent: true });
    await FileSystem.moveAsync({ from: uri, to: target });
  } catch (err) {
    target = uri;
  }
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  await Sharing.shareAsync(target, { mimeType: 'application/pdf', dialogTitle: doc.title, UTI: 'com.adobe.pdf' });
}

// ---------- one builder per section ----------
export function loansDoc(loans, type) {
  const lent = type === 'lent';
  const list = loans.filter((l) => l.type === type).map((l) => ({ ...l, c: computeLoan(l) }));
  const active = list.filter((l) => l.status === 'active');
  const rows = [...active, ...list.filter((l) => l.status !== 'active')].map((l) => [
    l.partyName,
    fmtDate(l.startDate),
    money(l.principal),
    l.interestType === 'none' ? 'None' : `${l.rate}%/${l.ratePer === 'month' ? 'mo' : 'yr'}`,
    money(l.c.paid),
    l.status === 'active' ? money(l.c.outstanding) : 'Closed',
  ]);
  return {
    title: lent ? 'Money Lent' : 'Money Borrowed',
    subtitle: `${active.length} active · ${list.length} in total`,
    color: lent ? '#1B7F5A' : '#C0392B',
    stats: [
      [lent ? 'To receive back' : 'To pay back', money(sum(active, (l) => l.c.outstanding))],
      ['Principal outstanding', money(sum(active, (l) => l.c.principalOutstanding))],
      ['Interest due', money(sum(active, (l) => l.c.interestOutstanding || 0))],
      [lent ? 'Received so far' : 'Paid so far', money(sum(list, (l) => l.c.paid))],
    ],
    tables: [{ title: 'Entries', head: [lent ? 'Lent to' : 'Borrowed from', 'Date', 'Principal', 'Interest', lent ? 'Received' : 'Paid', 'Outstanding'], rows, right: [2, 4, 5] }],
  };
}

export function goldDoc(entries, cur = 'INR') {
  const money = (n) => moneyIn(n, cur);
  const list = sortEntries(entries);
  const its = (e) => (e.items && e.items.length ? e.items : [{ purity: e.purity, grams: e.grams, value: e.amount }]);
  const g = (l, k) => Math.round(l.reduce((t, e) => t + its(e).filter((it) => !k || it.purity === k).reduce((u, it) => u + Number(it.grams || 0), 0), 0) * 1000) / 1000;
  return {
    title: cur === 'INR' ? 'Gold Purchases (₹)' : `Gold Purchases (${cur})`,
    subtitle: `${list.length} purchase${list.length === 1 ? '' : 's'}`,
    color: '#A8841A',
    stats: [
      ['Total gold', `${g(list)} g`],
      ['24 carat', `${g(list, '24K')} g`],
      ['22 carat', `${g(list, '22K')} g`],
      ['Total spent', money(sum(list))],
    ],
    tables: [
      {
        title: 'Purchases',
        head: ['Date', 'Type', 'Grams', 'Rate / g', 'Amount', 'Ornaments', 'Shop'],
        rows: list.map((e) => [fmtDate(e.date), e.purity, e.grams, money(e.ratePerGram), money(e.amount), e.ornament || '', e.shop || '']),
        right: [2, 3, 4],
        total: ['Total', '', g(list), '', money(sum(list)), '', ''],
      },
    ],
  };
}

export function shareDoc(entries, shares, prices = {}) {
  const list = sortEntries(entries);
  const out = sum(list.filter((e) => e.direction === 'out'));
  const inn = sum(list.filter((e) => e.direction === 'in'));
  const holdings = holdingsOf(list, shares).filter((h) => h.qty > 0);
  const priced = (h) => h.symbol && prices[h.symbol.toUpperCase()];
  const value = sum(holdings.filter(priced), (h) => priced(h).price * h.qty);
  const byHolder = {};
  list.forEach((e) => {
    const k = e.holderName || 'Not set';
    byHolder[k] = byHolder[k] || { out: 0, in: 0 };
    if (e.direction === 'out') byHolder[k].out += Number(e.amount || 0);
    if (e.direction === 'in') byHolder[k].in += Number(e.amount || 0);
  });
  const DIR = { out: 'Invested', in: 'Withdrawn', value: 'Current value' };
  return {
    title: 'Share Market',
    subtitle: `${list.length} entr${list.length === 1 ? 'y' : 'ies'}`,
    color: '#5E35B1',
    stats: [
      ['Invested', money(out)],
      ['Withdrawn', money(inn)],
      ['Net in market', money(r2(out - inn))],
      ...(value ? [['Live value of holdings', money(value)]] : []),
    ],
    tables: [
      {
        title: 'Holdings',
        head: ['Share', 'Qty', 'Avg cost', 'Cost', 'Price now', 'Value'],
        rows: holdings.map((h) => [h.name, h.qty, money(h.avg), money(h.cost), priced(h) ? money(priced(h).price) : '—', priced(h) ? money(r2(priced(h).price * h.qty)) : '—']),
        right: [1, 2, 3, 4, 5],
      },
      {
        title: 'By account holder',
        head: ['Account holder', 'Invested', 'Withdrawn', 'Net'],
        rows: Object.entries(byHolder).map(([k, v]) => [k, money(v.out), money(v.in), money(r2(v.out - v.in))]),
        right: [1, 2, 3],
      },
      {
        title: 'Entries',
        head: ['Date', 'Type', 'Share', 'Holder', 'Amount'],
        rows: list.map((e) => [fmtDate(e.date), DIR[e.direction] || e.direction, e.shareName ? `${e.shareName}${e.qty ? ' × ' + e.qty : ''}` : e.party || '', e.holderName || '', money(e.amount)]),
        right: [4],
      },
    ],
  };
}

export function pocketDoc(entries) {
  const list = sortEntries(entries);
  const byPerson = {};
  list.forEach((e) => (byPerson[e.party || 'Other'] = (byPerson[e.party || 'Other'] || 0) + Number(e.amount || 0)));
  const month = todayISO().slice(0, 7);
  return {
    title: 'Pocket Money',
    subtitle: `${list.length} payment${list.length === 1 ? '' : 's'}`,
    color: '#C2185B',
    stats: [
      ['Total given', money(sum(list))],
      ['This month', money(sum(list.filter((e) => (e.date || '').startsWith(month))))],
      ['People', String(Object.keys(byPerson).length)],
    ],
    tables: [
      { title: 'By person', head: ['Person', 'Total'], rows: Object.entries(byPerson).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, money(v)]), right: [1] },
      { title: 'Payments', head: ['Date', 'To', 'Mode', 'Note', 'Amount'], rows: list.map((e) => [fmtDate(e.date), e.party || '', e.mode || '', e.note || '', money(e.amount)]), right: [4] },
    ],
  };
}

export function receivedDoc(received, balances) {
  const list = sortEntries(received);
  const byType = {};
  list.forEach((r) => (byType[r.fundTypeLabel || 'Other'] = (byType[r.fundTypeLabel || 'Other'] || 0) + Number(r.amount || 0)));
  const left = sum(list, (r) => (balances && balances[r.id] != null ? balances[r.id] : Number(r.amount || 0)));
  return {
    title: 'Received Funds',
    subtitle: `${list.length} entr${list.length === 1 ? 'y' : 'ies'}`,
    color: '#00897B',
    stats: [
      ['Total received', money(sum(list))],
      ['Used', money(r2(sum(list) - left))],
      ['Balance', money(left)],
    ],
    tables: [
      { title: 'By type', head: ['Type', 'Total'], rows: Object.entries(byType).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, money(v)]), right: [1] },
      { title: 'Entries', head: ['Date', 'Received', 'Mode', 'Amount', 'Left'], rows: list.map((r) => [fmtDate(r.date), receivedTitle(r), r.mode || '', money(r.amount), money(balances ? balances[r.id] : r.amount)]), right: [3, 4] },
    ],
  };
}
