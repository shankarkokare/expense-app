import { translateHtml } from '../i18n';
// Purchase order as a PDF, shared to WhatsApp (or any app) from the phone.
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { money, fmtDate, catLabel, expTitle } from './format';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const orderCodeOf = (e) => e.orderCode || 'PO-' + e.id.slice(0, 6).toUpperCase();

// Fertilizer & insecticide orders go to the vendor with items and quantities only
export const hidePricesFor = (e) => e.category === 'farm' && ['fertilizer', 'insecticide'].includes(e.subType);
export const qtyText = (it) =>
  it.pumps ? `${it.quantity} ml (${it.pumps} pumps × ${it.mlPerPump} ml)` : it.quantity ? `${it.quantity}${it.unit ? ' ' + it.unit : ''}` : '';

export function poHtml(e, vendor, businessName = 'My Family Manager') {
  const noPrice = hidePricesFor(e) || !(Number(e.amount) > 0);
  const items = Array.isArray(e.items) && e.items.length ? e.items : [{ itemName: e.title, quantity: null, unit: '', rate: null, amount: e.amount }];
  const hasCrop = items.some((i) => i.cropName);
  const rows = items
    .map(
      (it, i) => `<tr>
        <td>${i + 1}</td>
        ${hasCrop ? `<td>${esc(it.cropName || '—')}</td>` : ''}
        <td>${esc(it.itemName)}${it.workName ? ' · ' + esc(it.workName) : ''}</td>
        <td class="r">${esc(qtyText(it) || '—')}</td>
        ${noPrice ? '' : `<td class="r">${it.rate ? esc(money(it.rate)) : '—'}</td><td class="r">${it.amount ? esc(money(it.amount)) : '—'}</td>`}
      </tr>`
    )
    .join('');
  const v = vendor || { name: e.vendorName };
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/>
  <style>
    body{font-family:Helvetica,Arial,sans-serif;color:#1A1F1C;padding:28px;font-size:13px}
    .top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #1B7F5A;padding-bottom:12px;margin-bottom:16px}
    h1{margin:0;color:#1B7F5A;font-size:22px} .muted{color:#6B7570}
    .box{background:#F4F6F5;border-radius:8px;padding:10px 12px;margin-bottom:14px}
    table{width:100%;border-collapse:collapse;margin-top:6px} th{background:#1B7F5A;color:#fff;text-align:left;padding:7px;font-size:12px}
    td{padding:7px;border-bottom:1px solid #E1E6E3} .r{text-align:right}
    .total td{font-weight:bold;font-size:15px;border-top:2px solid #1B7F5A;border-bottom:none}
    .note{margin-top:18px;padding:10px;border-left:4px solid #1B7F5A;background:#E3F2EC}
  </style></head><body>
  <div class="top">
    <div><h1>PURCHASE ORDER</h1><div class="muted">${esc(businessName)}</div></div>
    <div style="text-align:right"><div style="font-size:18px;font-weight:bold">${esc(orderCodeOf(e))}</div>
      <div class="muted">Date: ${esc(fmtDate(e.expenseDate || e.createdAt))}</div></div>
  </div>
  <div class="box"><b>To:</b> ${esc(v.name)}${v.contactPerson ? ' · ' + esc(v.contactPerson) : ''}<br/>
    ${v.phone ? 'Phone: ' + esc(v.phone) + '<br/>' : ''}${v.address ? esc(v.address) + '<br/>' : ''}${v.gstin ? 'GSTIN: ' + esc(v.gstin) : ''}</div>
  <div><b>For:</b> ${esc(expTitle(e))} <span class="muted">· ${esc(catLabel(e))}${e.eventName ? ' · Event: ' + esc(e.eventName) : ''}</span></div>
  <table>
    <tr><th>#</th>${hasCrop ? '<th>Crop</th>' : ''}<th>Item</th><th class="r">Qty</th>${noPrice ? '' : '<th class="r">Rate</th><th class="r">Amount</th>'}</tr>
    ${rows}
    ${noPrice ? '' : `<tr class="total"><td colspan="${hasCrop ? 5 : 4}" class="r">Total</td><td class="r">${esc(money(e.amount))}</td></tr>`}
  </table>
  ${e.description ? `<p><b>Details:</b> ${esc(e.description)}</p>` : ''}
  <div class="note">Please supply the above${noPrice ? ' and include your rates in the bill' : ''}. Send the bill (photo or PDF) on WhatsApp, quoting order number <b>${esc(orderCodeOf(e))}</b>.</div>
  <p class="muted" style="margin-top:24px">Requested by ${esc(e.requestedByName)}${e.supervisorName ? ' · Supervisor: ' + esc(e.supervisorName) : ''}</p>
  </body></html>`;
}

// Creates "PO-XXXXXX.pdf" and opens the share sheet (pick WhatsApp → vendor chat)
export async function sharePoPdf(e, vendor, businessName) {
  const { uri } = await Print.printToFileAsync({ html: translateHtml(poHtml(e, vendor, businessName)) });
  let target = uri;
  try {
    target = `${FileSystem.cacheDirectory}${orderCodeOf(e)}.pdf`;
    await FileSystem.deleteAsync(target, { idempotent: true });
    await FileSystem.moveAsync({ from: uri, to: target });
  } catch (err) {
    target = uri; // keep the generated name if renaming fails
  }
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  await Sharing.shareAsync(target, { mimeType: 'application/pdf', dialogTitle: `Send ${orderCodeOf(e)} to vendor`, UTI: 'com.adobe.pdf' });
}
