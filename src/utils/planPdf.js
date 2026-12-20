import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { money, fmtDate, todayISO } from './format';
import { balances, settleUp, sharesOf, tripSpent } from './tripSplit';
import { overall, subScores, bestIndex, showValue } from './analysis';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const CSS = `body{font-family:Helvetica,Arial,sans-serif;color:#1A1F1C;padding:26px;font-size:12px}h1{font-size:22px;margin:0}h2{font-size:14px;color:#5E35B1;border-bottom:2px solid #5E35B1;padding-bottom:4px;margin:22px 0 8px}
.sub{color:#6B7570;font-size:11px}table{width:100%;border-collapse:collapse;margin-top:6px}td,th{border:1px solid #E3E8E5;padding:6px 7px;text-align:left;vertical-align:top;font-size:11px}th{background:#F4F6F5;color:#1A1F1C;font-size:11px}
.pro{color:#14603F}.con{color:#9B2C2C}.chosen{background:#EAF7F0}.pill{display:inline-block;border-radius:8px;padding:1px 7px;font-size:10px;font-weight:bold;background:#F2EEFC;color:#4527A0}.grid{display:flex;gap:10px}.box{flex:1;border:1px solid #E3E8E5;border-radius:8px;padding:8px}.big{font-size:16px;font-weight:bold}`;
// same look, scoped under .plan so it can sit inside another report
export const PLAN_CSS = CSS.replace(/(^|})\s*([^{}]+)\{/g, (m, end, sel) => `${end}${sel.split(',').map((x) => '.plan ' + x.trim()).join(',')}{`).replace(/\.plan body/g, '.plan');
const STATUS = { todo: 'Not started', comparing: 'Comparing', final: 'Finalised', done: 'Done' };

async function share(html, name, title) {
  const { uri } = await Print.printToFileAsync({ html: `<html><head><meta charset="utf-8"><style>${CSS}</style></head><body>${html}</body></html>` });
  const safe = String(name || 'Report').replace(/[^A-Za-z0-9 _-]/g, '').trim().replace(/\s+/g, '_') || 'Report';
  let target = uri;
  try {
    target = `${FileSystem.cacheDirectory}${safe}.pdf`;
    await FileSystem.deleteAsync(target, { idempotent: true });
    await FileSystem.moveAsync({ from: uri, to: target });
  } catch (e) {
    target = uri;
  }
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  await Sharing.shareAsync(target, { mimeType: 'application/pdf', dialogTitle: title, UTI: 'com.adobe.pdf' });
}

// sub-activities: factor × option tables, scores, and the overall ranking
function analysisHtml(a, an) {
  const opts = an.options || [];
  const vals = (a.values || {})[an.id] || {};
  const subs = an.groups || [];
  if (!opts.length || !subs.length) return '';
  const res = overall(subs, opts, vals);
  const head = `<tr><th></th>${opts.map((o) => `<th>${esc(o.name)}</th>`).join('')}</tr>`;
  const ranking = res.subs.length
    ? `<h3 style="font-size:12px;margin:10px 0 2px">Overall result</h3><table><tr><th>Rank</th><th>${esc(an.optionWord || 'Option')}</th>${res.subs.map((s) => `<th>${esc(s.name)}</th>`).join('')}<th>Overall / 100</th></tr>${res.ranked
        .map((r, k) => `<tr class="${k === 0 ? 'chosen' : ''}"><td>${k + 1}</td><td><b>${esc(r.name)}</b></td>${r.bySub.map((v) => `<td>${v}</td>`).join('')}<td><b>${r.score}</b></td></tr>`)
        .join('')}</table>`
    : '';
  const tables = subs
    .map((s) => {
      const sc = subScores(s, opts, vals);
      const rows = (s.factors || [])
        .map((f) => {
          const b = bestIndex(f, opts, vals);
          return `<tr><td>${esc(f.name)}<div class="sub">${f.kind === 'text' ? 'note' : (f.better === 'low' ? 'lower better' : 'higher better') + ' · importance ' + (f.weight || 3) + '/5'}</div></td>${opts
            .map((o, i) => `<td class="${i === b ? 'pro' : ''}">${esc(showValue(f, (vals[o.id] || {})[f.id]))}${i === b ? ' ✓' : ''}</td>`)
            .join('')}</tr>`;
        })
        .join('');
      return `<h3 style="font-size:12px;margin:12px 0 2px">${esc(s.name)} <span class="sub">(importance ${s.weight || 3}/5)</span></h3><table>${head}${rows}<tr><td><b>Score / 100</b></td>${sc.map((x) => `<td><b>${x.score}</b></td>`).join('')}</tr></table>`;
    })
    .join('');
  return ranking + tables;
}

// Event plan: summary, every activity with all options (pros / cons, chosen one), timeline, payments
export function planSummary(ev, plan, spent) {
  const acts = plan.filter((p) => p.kind === 'activity');
  const tasks = plan.filter((p) => p.kind === 'task');
  const pays = plan.filter((p) => p.kind === 'payment');
  const reqs = [];
  acts.forEach((a) => (a.subs || []).filter((s) => s.type === 'requirements').forEach((s) => (s.items || []).forEach((it) => reqs.push({ ...it, actId: a.id, actName: a.name, subId: s.id }))));
  const reqAmt = (it) => Number(it.cost) || Number(it.quote) || 0;
  const chosenPrice = (a) => {
    const subs = (a.subs || []).filter((s) => s.type === 'analysis');
    const list = subs.length ? subs : [a];
    return list.reduce((t, s) => {
      const o = (s.options || []).find((x) => x.id === s.chosenId);
      return t + (o ? Number(o.price) || 0 : 0);
    }, 0);
  };
  const booked = acts.reduce((t, a) => t + chosenPrice(a), 0) + reqs.reduce((t, r) => t + reqAmt(r), 0);
  const toPay = pays.filter((p) => !p.paid).reduce((t, p) => t + (Number(p.amount) || 0), 0) + reqs.filter((r) => !r.paid).reduce((t, r) => t + reqAmt(r), 0);
  const budget = Number(ev.budget) || acts.reduce((t, a) => t + (Number(a.budget) || 0), 0);
  return { acts, tasks, pays, reqs, booked, toPay, budget, spent, done: acts.filter((a) => a.status === 'done' || a.status === 'final').length };
}
// the plan as HTML (summary, activities with analysis / requirements, timeline, payments)
export function eventPlanHtml(ev, plan, spent, by) {
  const s = planSummary(ev, plan, spent);
  const t = todayISO();
  const optTable = (an) => {
    const rows = (an.options || [])
      .map(
        (o) => `<tr class="${o.id === an.chosenId ? 'chosen' : ''}"><td><b>${esc(o.name)}</b>${o.id === an.chosenId ? ' <span class="pill">FINALISED</span>' : ''}${o.contact ? `<div class="sub">${esc(o.contact)} ${esc(o.phone || '')}</div>` : ''}</td>
<td>${o.price ? money(o.price) : '—'}</td><td>${'★'.repeat(Number(o.rating) || 0)}</td>
<td class="pro">${(o.pros || []).map((x) => '+ ' + esc(x)).join('<br>')}</td><td class="con">${(o.cons || []).map((x) => '− ' + esc(x)).join('<br>')}</td><td>${esc(o.note || '')}</td></tr>`
      )
      .join('');
    return rows ? `<table><tr><th>${esc(an.optionWord || 'Option')}</th><th>Price</th><th>Rating</th><th>Pros</th><th>Cons</th><th>Notes</th></tr>${rows}</table>` : '<p class="sub">Nothing added yet.</p>';
  };
  const reqTable = (rq) => {
    const items = rq.items || [];
    if (!items.length) return '<p class="sub">No requirements yet.</p>';
    const amt = (it) => Number(it.cost) || Number(it.quote) || 0;
    return `<table><tr><th>Requirement</th><th>Description</th><th>Quotation</th><th>Final cost</th><th>Status</th></tr>${items
      .map((it) => `<tr><td><b>${esc(it.name)}</b></td><td>${esc(it.description || '')}</td><td>${it.quote ? money(it.quote) : '—'}${it.quoteFrom ? `<div class="sub">${esc(it.quoteFrom)}</div>` : ''}</td><td>${it.cost ? money(it.cost) : '—'}</td><td>${it.paid ? 'Paid' : 'To pay'}</td></tr>`)
      .join('')}<tr><td colspan="3"><b>Estimated total</b></td><td colspan="2"><b>${money(items.reduce((t, x) => t + amt(x), 0))}</b></td></tr></table>`;
  };
  const actHtml = s.acts
    .map((a) => {
      const typed = (a.subs || []).filter((x) => x.type);
      const parts = typed.length
        ? typed
            .map((sb) => {
              if (sb.type === 'requirements') return `<h3 style="font-size:13px;margin:12px 0 2px">${esc(sb.name)} <span class="sub">(requirements)</span></h3>${reqTable(sb)}`;
              const ch = (sb.options || []).find((o) => o.id === sb.chosenId);
              return `<h3 style="font-size:13px;margin:12px 0 2px">${esc(sb.name)} <span class="sub">(analysis)</span></h3>${ch ? `<p><b>Finalised: ${esc(ch.name)}</b>${sb.reason ? ' — ' + esc(sb.reason) : ''}</p>` : ''}${analysisHtml(a, sb)}${optTable(sb)}`;
            })
            .join('')
        : (a.options || []).length
        ? analysisHtml({ values: { x: a.values || {} } }, { id: 'x', options: a.options, groups: a.subs || [], optionWord: a.optionWord }) + optTable(a)
        : '<p class="sub">No sub-activities yet.</p>';
      return `<h2>${esc(a.name)} — ${STATUS[a.status] || 'Not started'}</h2><div class="sub">${a.owner ? 'Owner ' + esc(a.ownerName || '') + ' · ' : ''}${a.due ? 'Decide by ' + fmtDate(a.due) + ' · ' : ''}${a.budget ? 'Budget ' + money(a.budget) : ''}</div>
${a.note ? `<p>${esc(a.note)}</p>` : ''}${parts}`;
    })
    .join('');
  const tl = [...s.tasks].sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
  return `<h1>${esc(ev.name)} — Event plan</h1><div class="sub">${ev.startDate ? fmtDate(ev.startDate) : ''}${ev.location ? ' · ' + esc(ev.location) : ''} · prepared by ${esc(by)} · ${fmtDate(t)}</div>
<h2>Summary</h2><div class="grid"><div class="box">Budget<div class="big">${money(s.budget)}</div></div><div class="box">Spent<div class="big">${money(s.spent)}</div></div><div class="box">Booked (finalised + requirements)<div class="big">${money(s.booked)}</div></div><div class="box">Still to pay<div class="big">${money(s.toPay)}</div></div></div>
<p>Activities finalised or done: <b>${s.done} of ${s.acts.length}</b> · Tasks done: <b>${s.tasks.filter((x) => x.done).length} of ${s.tasks.length}</b></p>
${actHtml}
<h2>Timeline</h2>${tl.length ? `<table><tr><th>Date</th><th>Task</th><th>Status</th></tr>${tl.map((x) => `<tr><td>${x.date ? fmtDate(x.date) : '—'}</td><td>${esc(x.title)}</td><td>${x.done ? 'Done' : x.date && x.date < t ? '<b style="color:#C0392B">Overdue</b>' : 'Pending'}</td></tr>`).join('')}</table>` : '<p class="sub">No tasks.</p>'}
<h2>Payments</h2>${s.pays.length ? `<table><tr><th>Due</th><th>To</th><th>For</th><th>Amount</th><th>Status</th></tr>${[...s.pays].sort((a, b) => (a.date || '9').localeCompare(b.date || '9')).map((p) => `<tr><td>${p.date ? fmtDate(p.date) : '—'}</td><td>${esc(p.vendor)}</td><td>${esc(p.what || '')}</td><td>${money(p.amount)}</td><td>${p.paid ? 'Paid' : 'Due'}</td></tr>`).join('')}</table>` : '<p class="sub">No payments planned.</p>'}`;
}

export async function shareEventPlan(ev, plan, spent, by) {
  await share(eventPlanHtml(ev, plan, spent, by), `${ev.name} plan`, `${ev.name} plan`);
}

// Trip: totals, each person, who pays whom, all expenses
export async function shareTripReport(trip, items, by) {
  const bal = balances(trip.people, items);
  const plan = settleUp(bal);
  const name = (id) => (trip.people.find((p) => p.id === id) || {}).name || '?';
  const exp = items.filter((i) => i.kind !== 'settle').sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const html = `<h1>${esc(trip.name)}</h1><div class="sub">${esc(trip.type)} trip${trip.place ? ' · ' + esc(trip.place) : ''}${trip.startDate ? ' · ' + fmtDate(trip.startDate) : ''}${trip.endDate ? ' – ' + fmtDate(trip.endDate) : ''} · prepared by ${esc(by)}</div>
<h2>Summary</h2><div class="grid"><div class="box">Total spent<div class="big">${money(tripSpent(items))}</div></div><div class="box">People<div class="big">${trip.people.length}</div></div>${trip.budget ? `<div class="box">Budget<div class="big">${money(trip.budget)}</div></div>` : ''}</div>
<h2>Each person</h2><table><tr><th>Name</th><th>Paid</th><th>Share</th><th>Balance</th></tr>${bal.map((b) => `<tr><td>${esc(b.name)}</td><td>${money(b.paid)}</td><td>${money(b.share)}</td><td style="color:${b.net >= 0 ? '#14603F' : '#9B2C2C'}">${b.net >= 0 ? 'gets ' : 'owes '}${money(Math.abs(b.net))}</td></tr>`).join('')}</table>
<h2>Who pays whom</h2>${plan.length ? `<table>${plan.map((p) => `<tr><td>${esc(p.fromName)} → ${esc(p.toName)}</td><td><b>${money(p.amount)}</b></td></tr>`).join('')}</table>` : '<p>Everyone is settled.</p>'}
<h2>Expenses (${exp.length})</h2><table><tr><th>Date</th><th>What</th><th>Paid by</th><th>Amount</th><th>Split</th></tr>${exp.map((e) => { const s = sharesOf(e); return `<tr><td>${e.date ? fmtDate(e.date) : ''}</td><td>${esc(e.title || e.catLabel || '')}</td><td>${esc(name(e.paidBy))}</td><td>${money(e.amount)}</td><td>${Object.keys(s).map((k) => esc(name(k)) + ' ' + money(s[k])).join(', ')}</td></tr>`; }).join('')}</table>`;
  await share(html, `${trip.name} trip`, `${trip.name} trip`);
}
export function tripText(trip, items) {
  const bal = balances(trip.people, items);
  const plan = settleUp(bal);
  return [`*${trip.name}* — total ${money(tripSpent(items))}`, '', ...bal.map((b) => `${b.name}: paid ${money(b.paid)}, share ${money(b.share)} → ${b.net >= 0 ? 'gets' : 'owes'} ${money(Math.abs(b.net))}`), '', plan.length ? '*Who pays whom*' : 'Everyone is settled ✅', ...plan.map((p) => `${p.fromName} → ${p.toName}: ${money(p.amount)}`)].join('\n');
}
