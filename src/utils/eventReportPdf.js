import { translateHtml } from '../i18n';
import { eventPlanHtml, PLAN_CSS } from './planPdf';
// Event report as a PDF: every expense with its items, and the totals
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { money, fmtDate, catLabel, spentAmount, expTitle } from './format';
import { STATUS, EVENT_TYPES } from '../theme';
import { qtyText } from './poPdf';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const COUNTED = ['approved', 'processing', 'partial', 'review', 'processed', 'settled', 'paid'];
const PAID = ['partial', 'processed', 'settled', 'paid'];

export function eventReportHtml(ev, expenses, { preparedBy, plan, spent } = {}) {
  const type = (EVENT_TYPES.find((t) => t.key === ev.type) || {}).label || '';
  const list = [...expenses].sort((a, b) => (a.expenseDate || '').localeCompare(b.expenseDate || ''));
  const counted = list.filter((e) => COUNTED.includes(e.status));
  const total = counted.reduce((t, e) => t + Number(e.amount || 0), 0);
  const paid = list.filter((e) => PAID.includes(e.status)).reduce((t, e) => t + spentAmount(e), 0);
  const pendingPay = counted.reduce((t, e) => t + Math.max(0, Number(e.amount || 0) - (PAID.includes(e.status) ? spentAmount(e) : 0)), 0);
  const awaiting = list.filter((e) => ['pending', 'info_requested'].includes(e.status)).reduce((t, e) => t + Number(e.amount || 0), 0);

  const group = (keyFn) => {
    const m = {};
    counted.forEach((e) => {
      const k = keyFn(e);
      m[k] = (m[k] || 0) + Number(e.amount || 0);
    });
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  };
  const byCat = group((e) => catLabel(e).split(' · ')[0]);
  const byPerson = group((e) => e.requestedByName || '—');
  const byVendor = group((e) => (e.vendorId ? e.vendorName : 'No vendor'));
  const table = (title, rows) =>
    rows.length
      ? `<h3>${esc(title)}</h3><table class="mini">${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="r">${esc(money(v))}</td></tr>`).join('')}</table>`
      : '';

  const rows = list
    .map((e, i) => {
      const items = Array.isArray(e.items) && e.items.length
        ? `<div class="items">${e.items
            .map((it) => `${esc(it.itemName)}${qtyText(it) ? ' · ' + esc(qtyText(it)) : ''}${it.rate ? ' × ' + esc(money(it.rate)) : ''}${it.amount ? ' = ' + esc(money(it.amount)) : ''}`)
            .join('<br/>')}</div>`
        : '';
      const pays = (e.payments || []).length
        ? `<div class="items">Paid: ${e.payments.map((p) => `${esc(fmtDate(p.date))} ${esc(money(p.amount))} (${esc(p.mode)})`).join(', ')}</div>`
        : '';
      const out = !COUNTED.includes(e.status);
      return `<tr class="${out ? 'out' : ''}">
        <td>${i + 1}</td>
        <td>${esc(fmtDate(e.expenseDate || e.createdAt))}</td>
        <td><b>${esc(expTitle(e))}</b><div class="muted">${esc(catLabel(e))}${e.vendorId ? ' · ' + esc(e.vendorName) : ''}</div>${items}${pays}</td>
        <td>${esc(e.requestedByName)}</td>
        <td>${esc((STATUS[e.status] || {}).label || e.status)}</td>
        <td class="r">${Number(e.amount) > 0 ? esc(money(e.amount)) : 'As per bill'}</td>
        <td class="r">${PAID.includes(e.status) ? esc(money(spentAmount(e))) : '—'}</td>
      </tr>`;
    })
    .join('');

  return `<!DOCTYPE html><html><head><meta charset="utf-8"/>
  <style>
    body{font-family:Helvetica,Arial,sans-serif;color:#1A1F1C;padding:24px;font-size:12px}
    .top{border-bottom:3px solid #6A1B9A;padding-bottom:10px;margin-bottom:14px}
    h1{margin:0;color:#6A1B9A;font-size:22px} h3{margin:16px 0 6px;color:#6A1B9A}
    .muted{color:#6B7570;font-size:11px}
    .tiles{display:flex;gap:8px;margin:10px 0}
    .tile{flex:1;background:#F4F6F5;border-radius:8px;padding:8px 10px}
    .tile b{display:block;font-size:15px;margin-top:2px}
    table{width:100%;border-collapse:collapse} th{background:#6A1B9A;color:#fff;text-align:left;padding:6px;font-size:11px}
    td{padding:6px;border-bottom:1px solid #E1E6E3;vertical-align:top} .r{text-align:right;white-space:nowrap}
    .items{color:#444;font-size:11px;margin-top:3px} tr.out td{color:#9AA19D;text-decoration:line-through}
    .total td{font-weight:bold;font-size:13px;border-top:2px solid #6A1B9A;border-bottom:none}
    table.mini{width:60%} .cols{display:flex;gap:16px} .cols>div{flex:1}
    ${plan && plan.length ? PLAN_CSS : ''}
  </style></head><body>
  <div class="top">
    <h1>${esc(ev.name)} · Expense report</h1>
    <div class="muted">${esc(type)} · ${esc(fmtDate(ev.startDate))}${ev.endDate && ev.endDate !== ev.startDate ? ' – ' + esc(fmtDate(ev.endDate)) : ''}${ev.location ? ' · ' + esc(ev.location) : ''}</div>
    <div class="muted">Generated ${esc(fmtDate(new Date().toISOString().slice(0, 10)))}${preparedBy ? ' by ' + esc(preparedBy) : ''}</div>
  </div>
  <div class="tiles">
    <div class="tile">Total expenses<b>${esc(money(total))}</b><span class="muted">${counted.length} approved</span></div>
    <div class="tile">Paid<b>${esc(money(paid))}</b></div>
    <div class="tile">To be paid<b>${esc(money(pendingPay))}</b></div>
    ${ev.budget ? `<div class="tile">Budget<b>${esc(money(ev.budget))}</b><span class="muted">${total > ev.budget ? 'Over by ' + esc(money(total - ev.budget)) : esc(money(ev.budget - total)) + ' left'}</span></div>` : ''}
  </div>
  ${awaiting ? `<div class="muted">+ ${esc(money(awaiting))} awaiting approval (not in totals)</div>` : ''}
  <h3>Expenses (${list.length})</h3>
  <table>
    <tr><th>#</th><th>Date</th><th>Expense</th><th>By</th><th>Status</th><th class="r">Amount</th><th class="r">Paid</th></tr>
    ${rows}
    <tr class="total"><td colspan="5" class="r">Total (approved)</td><td class="r">${esc(money(total))}</td><td class="r">${esc(money(paid))}</td></tr>
  </table>
  <div class="cols">
    <div>${table('By category', byCat)}</div>
    <div>${table('By person', byPerson)}</div>
  </div>
  ${table('By vendor', byVendor)}
  <p class="muted" style="margin-top:18px">Rejected and cancelled expenses are struck through and not counted.</p>
  ${plan && plan.length ? `<div class="plan" style="page-break-before:always">${eventPlanHtml(ev, plan, spent != null ? spent : total, preparedBy || '')}</div>` : ''}
  </body></html>`;
}

export async function shareEventReport(ev, expenses, opts) {
  const { uri } = await Print.printToFileAsync({ html: translateHtml(eventReportHtml(ev, expenses, opts)) });
  const safe = String(ev.name || 'Event').replace(/[^A-Za-z0-9 _-]/g, '').trim().replace(/\s+/g, '_') || 'Event';
  let target = uri;
  try {
    target = `${FileSystem.cacheDirectory}${safe}_report.pdf`;
    await FileSystem.deleteAsync(target, { idempotent: true });
    await FileSystem.moveAsync({ from: uri, to: target });
  } catch (err) {
    target = uri;
  }
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  await Sharing.shareAsync(target, { mimeType: 'application/pdf', dialogTitle: `${ev.name} report`, UTI: 'com.adobe.pdf' });
}

// ---------- vendor statement (one vendor, one event) ----------
export function vendorTotals(list) {
  const counted = list.filter((e) => COUNTED.includes(e.status));
  const total = counted.reduce((t, e) => t + Number(e.amount || 0), 0);
  const paid = counted.reduce((t, e) => t + (PAID.includes(e.status) ? Number(e.paidAmount != null ? e.paidAmount : e.amount || 0) : 0), 0);
  const waiting = list.filter((e) => ['pending', 'info_requested'].includes(e.status)).reduce((t, e) => t + Number(e.amount || 0), 0);
  return { total, paid, pending: Math.max(0, total - paid), waiting, count: list.length };
}
export function vendorStatementHtml(ev, vendorName, list, { preparedBy } = {}) {
  const t = vendorTotals(list);
  const rows = [...list]
    .sort((a, b) => (a.expenseDate || '').localeCompare(b.expenseDate || ''))
    .map((e) => {
      const off = ['rejected', 'cancelled'].includes(e.status);
      const paid = PAID.includes(e.status) ? Number(e.paidAmount != null ? e.paidAmount : e.amount || 0) : 0;
      return `<tr${off ? ' style="text-decoration:line-through;color:#999"' : ''}><td>${esc(fmtDate(e.expenseDate))}</td><td>${esc(expTitle(e))}${(e.items || []).length ? `<div class="muted">${esc(e.items.map((i) => i.itemName).join(', '))}</div>` : ''}</td><td>${esc((STATUS[e.status] || {}).label || e.status)}</td><td class="r">${money(e.amount)}</td><td class="r">${money(paid)}</td><td class="r">${money(off ? 0 : Math.max(0, Number(e.amount || 0) - paid))}</td></tr>`;
    })
    .join('');
  return `<html><head><meta charset="utf-8"><style>
  body{font-family:Helvetica,Arial;color:#1A1F1C;padding:24px;font-size:12px}h1{font-size:20px;margin:0}.muted{color:#6B7570;font-size:11px}
  table{width:100%;border-collapse:collapse;margin-top:14px}th,td{border-bottom:1px solid #E3E7E4;padding:7px 6px;text-align:left;vertical-align:top}th{background:#F1F5F2}.r{text-align:right}
  .tiles{display:flex;gap:10px;margin-top:14px}.tile{flex:1;border:1px solid #E3E7E4;border-radius:10px;padding:10px}.tile b{font-size:16px;display:block}
  </style></head><body>
  <h1>${esc(vendorName)}</h1><div class="muted">Statement for ${esc(ev.name)} · ${t.count} expense${t.count === 1 ? '' : 's'}${preparedBy ? ' · prepared by ' + esc(preparedBy) : ''} · ${esc(fmtDate(new Date().toISOString().slice(0, 10)))}</div>
  <div class="tiles"><div class="tile"><span class="muted">Total</span><b>${money(t.total)}</b></div><div class="tile"><span class="muted">Paid</span><b style="color:#1B7F5A">${money(t.paid)}</b></div><div class="tile"><span class="muted">Pending</span><b style="color:${t.pending > 0.5 ? '#C62828' : '#1B7F5A'}">${money(t.pending)}</b></div></div>
  ${t.waiting ? `<p class="muted">${money(t.waiting)} more is waiting for approval and not counted above.</p>` : ''}
  <table><tr><th>Date</th><th>Expense</th><th>Status</th><th class="r">Amount</th><th class="r">Paid</th><th class="r">Pending</th></tr>${rows}
  <tr><th colspan="3">Total</th><th class="r">${money(t.total)}</th><th class="r">${money(t.paid)}</th><th class="r">${money(t.pending)}</th></tr></table>
  </body></html>`;
}
export async function shareVendorStatement(ev, vendorName, list, opts = {}) {
  const { uri } = await Print.printToFileAsync({ html: translateHtml(vendorStatementHtml(ev, vendorName, list, opts)) });
  const safe = `${ev.name}_${vendorName}`.replace(/[^A-Za-z0-9 _-]/g, '').trim().replace(/\s+/g, '_') || 'Statement';
  let target = uri;
  try {
    target = `${FileSystem.cacheDirectory}${safe}_statement.pdf`;
    await FileSystem.deleteAsync(target, { idempotent: true });
    await FileSystem.moveAsync({ from: uri, to: target });
  } catch (err) {
    target = uri;
  }
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  await Sharing.shareAsync(target, { mimeType: 'application/pdf', dialogTitle: `${vendorName} statement`, UTI: 'com.adobe.pdf' });
}
