import { translateHtml } from '../i18n';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { money, fmtDate, todayISO } from './format';
import { balances, settleUp, sharesOf, tripSpent } from './tripSplit';
import { overall, subScores, bestIndex, showValue } from './analysis';
import { costTotals, cheapestIndex, valueAmount, overPeriod, costPoints, lakh } from './costs';
import { runPlan, fmtMin, fmtQty, fmtWhen, DAYS } from './production';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const CSS = `body{font-family:Helvetica,Arial,sans-serif;color:#1A1F1C;padding:26px;font-size:12px}h1{font-size:22px;margin:0}h2{font-size:14px;color:#5E35B1;border-bottom:2px solid #5E35B1;padding-bottom:4px;margin:22px 0 8px}
.sub{color:#6B7570;font-size:11px}table{width:100%;border-collapse:collapse;margin-top:6px}td,th{border:1px solid #E3E8E5;padding:6px 7px;text-align:left;vertical-align:top;font-size:11px}th{background:#F4F6F5;color:#1A1F1C;font-size:11px}
.pro{color:#14603F}.con{color:#9B2C2C}.chosen{background:#EAF7F0}.pill{display:inline-block;border-radius:8px;padding:1px 7px;font-size:10px;font-weight:bold;background:#F2EEFC;color:#4527A0}.grid{display:flex;gap:10px}.box{flex:1;border:1px solid #E3E8E5;border-radius:8px;padding:8px}.big{font-size:16px;font-weight:bold}`;
// same look, scoped under .plan so it can sit inside another report
export const PLAN_CSS = CSS.replace(/(^|})\s*([^{}]+)\{/g, (m, end, sel) => `${end}${sel.split(',').map((x) => '.plan ' + x.trim()).join(',')}{`).replace(/\.plan body/g, '.plan');
const STATUS = { todo: 'Not started', comparing: 'Comparing', final: 'Finalised', done: 'Done' };

async function share(html, name, title) {
  const { uri } = await Print.printToFileAsync({ html: translateHtml(`<html><head><meta charset="utf-8"><style>${CSS}</style></head><body>${html}</body></html>`) });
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
  if (!opts.length || (!subs.length && !(an.costGroups || []).length)) return '';
  const res = overall(subs, opts, vals);
  const head = `<tr><th></th>${opts.map((o) => `<th>${esc(o.name)}</th>`).join('')}</tr>`;
  const ranking = res.subs.length
    ? `<h3 style="font-size:12px;margin:10px 0 2px">Rating result</h3><table><tr><th>Rank</th><th>${esc(an.optionWord || 'Option')}</th>${res.subs.map((s) => `<th>${esc(s.name)}</th>`).join('')}<th>Overall / 100</th></tr>${res.ranked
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
  // cost analysis
  const months = Number(an.months) || 12;
  const cg = an.costGroups || [];
  const costsV = (a.costs || {})[an.id] || {};
  const ct = costTotals(cg, opts, costsV, months);
  let costHtml = '';
  if (ct.items.length) {
    const rowsC = cg
      .map((g) => `<tr><td colspan="${opts.length + 1}" style="background:#FDF2F1;font-weight:bold;color:#C0392B">${esc(g.name)}</td></tr>` + (g.items || [])
          .map((x) => {
            const bi = cheapestIndex(x, opts, costsV);
            return `<tr><td>${esc(x.name)}<div class="sub">${x.freq === 'once' ? 'one-time' : x.freq}</div></td>${opts
              .map((o, i) => {
                const v = overPeriod(x, valueAmount((costsV[o.id] || {})[x.id]), months);
                return `<td class="${i === bi ? 'pro' : ''}">${v == null ? '—' : money(Math.round(v))}${i === bi ? ' ✓' : ''}</td>`;
              })
              .join('')}</tr>`;
          })
          .join(''))
      .join('');
    costHtml = `<h3 style="font-size:12px;margin:12px 0 2px">Cost analysis <span class="sub">(over ${months} months)</span></h3><table>${head}${rowsC}
${ct.partial ? `<tr><td colspan="${opts.length + 1}" class="sub">Some costs are not entered: the cheapest is judged on the ${ct.commonCount} costs entered for every option.</td></tr>` : ''}<tr><td><b>Total ${months} months</b></td>${ct.rows.map((r) => `<td class="${ct.ranked[0] && r.id === ct.ranked[0].id ? 'pro' : ''}"><b>${money(r.total)}</b>${r.missing ? `<div class="sub">${r.missing} not entered</div>` : ''}</td>`).join('')}</tr>
<tr><td>One-time</td>${ct.rows.map((r) => `<td>${money(r.once)}</td>`).join('')}</tr><tr><td>Per month</td>${ct.rows.map((r) => `<td>${money(r.perMonth)}</td>`).join('')}</tr></table>`;
  }
  // combined
  const hasR = res.subs.length > 0;
  const hasC = ct.items.length > 0 && ct.ranked.some((r) => r.total > 0);
  let combHtml = '';
  if (hasR && hasC) {
    const w = an.ratingWeight == null ? 60 : Number(an.ratingWeight);
    const comb = opts
      .map((o) => {
        const r = (res.rows.find((x) => x.id === o.id) || {}).score || 0;
        const c = (ct.rows.find((x) => x.id === o.id) || {}).total || 0;
        const cmp = (ct.rows.find((x) => x.id === o.id) || {}).compare || 0;
        return { name: o.name, r, c, s: Math.round((w * r + (100 - w) * costPoints(cmp, ct.min)) / 100) };
      })
      .sort((x, y) => y.s - x.s);
    combHtml = `<h3 style="font-size:12px;margin:12px 0 2px">Combined result <span class="sub">(rating ${w}% · cost ${100 - w}%)</span></h3><table><tr><th>Rank</th><th>${esc(an.optionWord || 'Option')}</th><th>Rating</th><th>Cost ${months} mo</th><th>Combined</th></tr>${comb
      .map((x, k) => `<tr class="${k === 0 ? 'chosen' : ''}"><td>${k + 1}</td><td><b>${esc(x.name)}</b></td><td>${x.r}</td><td>${money(x.c)}</td><td><b>${x.s}</b></td></tr>`)
      .join('')}</table>`;
  }
  return combHtml + ranking + tables + costHtml;
}

// Gantt: one bar per activity (created → decide-by), tasks ◆, payments ₹, today and event-day lines
function ganttSvg(ev, s) {
  const iso = (d) => (d && d.toDate ? d.toDate() : d && d.seconds ? new Date(d.seconds * 1000) : null);
  const dayN = (str) => (str ? Math.floor(new Date(str + 'T00:00:00').getTime() / 86400000) : null);
  const today = Math.floor(Date.now() / 86400000);
  const acts = s.acts.map((a) => {
    const c = iso(a.createdAt);
    const st = c ? Math.floor(c.getTime() / 86400000) : today;
    return { a, start: st, end: dayN(a.due) };
  });
  const tasks = s.tasks.filter((t) => t.date).map((t) => ({ t, d: dayN(t.date), act: t.activityId }));
  const pays = s.pays.filter((p) => p.date).map((p) => ({ p, d: dayN(p.date), act: p.activityId }));
  const evDay = dayN(ev.startDate);
  const all = [today, evDay, ...acts.map((x) => x.start), ...acts.map((x) => x.end), ...tasks.map((x) => x.d), ...pays.map((x) => x.d)].filter((x) => x != null);
  if (!acts.length && !tasks.length && !pays.length) return '';
  const lo = Math.min(...all) - 2;
  const hi = Math.max(...all) + 3;
  const span = Math.max(7, hi - lo);
  const L = 150;
  const W = 640;
  const X = (d) => L + ((W - L - 20) * (d - lo)) / span;
  const general = { a: { id: '_', name: 'Other tasks & needs', color: '#7F8C8D', status: 'todo' }, start: null, end: null };
  const rows = [...acts, ...(tasks.some((x) => !x.act) || pays.some((x) => !x.act) ? [general] : [])];
  const H = 46 + rows.length * 40 + 30;
  const prog = { todo: 0, comparing: 0.45, final: 0.8, done: 1 };
  const STN = { todo: 'Not started', comparing: 'Comparing', final: 'Finalised', done: 'Done' };
  let svg = '';
  // month labels + date ticks
  const step = span > 120 ? 14 : span > 50 ? 7 : span > 20 ? 5 : 2;
  for (let d = lo; d <= hi; d++) {
    const dt = new Date(d * 86400000);
    if (dt.getUTCDate() === 1 || d === lo) svg += `<text x="${X(d) + 3}" y="12" font-size="10" fill="#6B7570" font-weight="bold">${dt.toLocaleString('en', { month: 'short', timeZone: 'UTC' })}</text><line x1="${X(d)}" y1="0" x2="${X(d)}" y2="${H - 24}" stroke="#E3E8E5"/>`;
    if ((d - lo) % step === 0) svg += `<text x="${X(d)}" y="26" font-size="8" fill="#9AA39F" text-anchor="middle">${dt.getUTCDate()}</text>`;
  }
  rows.forEach((r, i) => {
    const y = 40 + i * 40;
    const c = r.a.color || '#5E35B1';
    svg += `<text x="0" y="${y + 14}" font-size="11" font-weight="bold" fill="#1A1F1C">${esc(String(r.a.name).slice(0, 24))}</text><text x="0" y="${y + 27}" font-size="9" fill="#6B7570">${r.a.id === '_' ? '' : STN[r.a.status] || ''}</text>`;
    if (r.start != null) {
      const end = r.end != null ? r.end : Math.max(r.start + 1, today);
      const w = Math.max(6, X(end) - X(r.start));
      const pr = prog[r.a.status] || 0;
      svg += `<rect x="${X(r.start)}" y="${y + 4}" width="${w}" height="16" rx="8" fill="${c}" opacity="${r.a.status === 'done' ? 0.35 : 0.18}"/>`;
      if (pr && r.a.status !== 'done') svg += `<rect x="${X(r.start)}" y="${y + 4}" width="${Math.max(6, w * pr)}" height="16" rx="8" fill="${c}"/>`;
      svg += `<text x="${X(r.start) + w + 4}" y="${y + 16}" font-size="8" fill="#6B7570">${r.end != null ? (r.a.status === 'done' ? 'done' : 'decide by') : 'no date'}</text>`;
    }
    tasks.filter((x) => (r.a.id === '_' ? !x.act : x.act === r.a.id)).forEach((x) => (svg += `<rect x="${X(x.d) - 5}" y="${y + 25}" width="10" height="10" transform="rotate(45 ${X(x.d)} ${y + 30})" fill="${x.t.done ? '#9AA39F' : '#2D6CDF'}"/>`));
    pays.filter((x) => (r.a.id === '_' ? !x.act : x.act === r.a.id)).forEach((x) => (svg += `<circle cx="${X(x.d)}" cy="${y + 30}" r="6" fill="${x.p.paid ? '#9AA39F' : '#F5B700'}"/><text x="${X(x.d)}" y="${y + 33}" font-size="8" text-anchor="middle" fill="#fff" font-weight="bold">₹</text>`));
  });
  svg += `<line x1="${X(today)}" y1="30" x2="${X(today)}" y2="${H - 24}" stroke="#C0392B" stroke-dasharray="4 3"/><text x="${X(today) + 3}" y="${H - 12}" font-size="9" fill="#C0392B" font-weight="bold">Today</text>`;
  if (evDay != null) svg += `<line x1="${X(evDay)}" y1="30" x2="${X(evDay)}" y2="${H - 24}" stroke="#5E35B1" stroke-width="2"/><text x="${X(evDay) > W - 140 ? X(evDay) - 3 : X(evDay) + 3}" text-anchor="${X(evDay) > W - 140 ? 'end' : 'start'}" y="${H - 2}" font-size="9" fill="#5E35B1" font-weight="bold">Event day ${fmtDate(ev.startDate)}</text>`;
  const leg = `<div class="sub" style="margin-top:4px">Bar = activity from start to "decide by" (filled part = progress) · ◆ task · ₹ expense needed · grey = done / purchased</div>`;
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;margin-top:8px">${svg}</svg>${leg}`;
}

// Production: products, machines and every plan with its calculation
function productionHtml(plan) {
  const products = plan.filter((p) => p.kind === 'product');
  const machines = plan.filter((p) => p.kind === 'machine');
  const plans = plan.filter((p) => p.kind === 'prodplan');
  if (!products.length && !machines.length) return '';
  const pn = (id) => (products.find((p) => p.id === id) || {}).name || '?';
  let h = `<h2>Production</h2>`;
  if (products.length) h += `<h3 style="font-size:12px;margin:8px 0 2px">Products</h3><table><tr><th>Product</th><th>Raw materials (yield)</th></tr>${products.map((p) => `<tr><td><b>${esc(p.name)}</b> <span class="sub">per ${esc(p.unit)}</span></td><td>${(p.raws || []).map((r) => `${esc(r.name)} ${r.yield}% → ${fmtQty(100 / (Number(r.yield) || 100))} ${esc(r.unit || '')} per ${esc(p.unit)}`).join('<br>')}</td></tr>`).join('')}</table>`;
  if (machines.length) h += `<h3 style="font-size:12px;margin:10px 0 2px">Machines</h3><table><tr><th>Machine</th><th>Count</th><th>Capacity / cycle</th><th>Cycle time</th></tr>${machines.map((m) => `<tr><td><b>${esc(m.name)}</b></td><td>${m.count || 1}</td><td>${fmtQty(m.capacity || 0)} ${esc(m.capUnit || '')}</td><td>${(m.makes || []).map((x) => `${esc(pn(x.productId))}: ${fmtMin(x.cycleMin)}`).join('<br>')}</td></tr>`).join('')}</table>`;
  plans.forEach((pl) => {
    const r = runPlan(pl, products, machines);
    h += `<h3 style="font-size:12px;margin:12px 0 2px">Plan: ${esc(pl.name)} — delivery ${fmtWhen(r.delivery)}</h3><div class="sub">Start ${fmtWhen(r.start)} · ${r.days} working days · gap ${fmtMin(pl.gapMin || 0)} · ${pl.hoursPerDay || 10} h/day${pl.weeklyOff != null ? ' · ' + DAYS[pl.weeklyOff] + ' off' : ''}</div>
<table><tr><th>Product</th><th>Machine</th><th>Cycles</th><th>Time</th><th>Raw material</th><th>Start</th><th>Ready by</th></tr>${r.lines.map((l) => `<tr><td><b>${esc(l.product.name)}</b> ${fmtQty(l.qty)} ${esc(l.product.unit)}</td><td>${esc(l.machine.name)}${l.count > 1 ? ' ×' + l.count : ''}</td><td>${l.cycles}${l.count > 1 ? ` (${l.rounds} rounds)` : ''}</td><td>${fmtMin(l.runMin)}</td><td>${l.raws.map((x) => `${esc(x.name)} ${fmtQty(x.qty)} ${esc(x.unit)}`).join('<br>')}</td><td>${fmtWhen(l.start)}</td><td><b>${fmtWhen(l.end)}</b></td></tr>`).join('')}</table>
<div style="margin-top:4px"><b>Total raw material:</b> ${r.raws.map((x) => `${esc(x.name)} ${fmtQty(x.qty)} ${esc(x.unit)}${x.madeHere != null ? ' (made in this plan)' : ''}`).join(' · ')}</div>${r.problems.length ? `<div style="color:#C0392B">⚠ ${r.problems.map(esc).join(' · ')}</div>` : ''}`;
  });
  return h;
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
<h2>Summary</h2><div class="grid"><div class="box">Budget<div class="big">${money(s.budget)}</div></div><div class="box">Spent<div class="big">${money(s.spent)}</div></div><div class="box">Booked (finalised + requirements)<div class="big">${money(s.booked)}</div></div><div class="box">Still needed<div class="big">${money(s.toPay)}</div></div></div>
<p>Activities finalised or done: <b>${s.done} of ${s.acts.length}</b> · Tasks done: <b>${s.tasks.filter((x) => x.done).length} of ${s.tasks.length}</b></p>
${actHtml}
<h2>Timeline</h2>${ganttSvg(ev, s)}${tl.length ? `<table><tr><th>Date</th><th>Task</th><th>Status</th></tr>${tl.map((x) => `<tr><td>${x.date ? fmtDate(x.date) : '—'}</td><td>${esc(x.title)}</td><td>${x.done ? 'Done' : x.date && x.date < t ? '<b style="color:#C0392B">Overdue</b>' : 'Pending'}</td></tr>`).join('')}</table>` : '<p class="sub">No tasks.</p>'}
<h2>Expenses needed</h2>${s.pays.length || s.reqs.length ? `<table><tr><th>Item</th><th>Activity / vendor</th><th>Needed by</th><th>Estimate</th><th>Status</th></tr>${[...s.pays.map((p) => ({ t: p.what || p.vendor, sub: [p.actName, p.what ? p.vendor : null].filter(Boolean).join(' · '), d: p.date, a: p.amount, done: p.purchased || p.paid, pa: p.purchasedAmount })), ...s.reqs.map((r) => ({ t: r.name, sub: [r.actName, r.quoteFrom].filter(Boolean).join(' · '), d: null, a: Number(r.cost) || Number(r.quote) || 0, done: r.paid, pa: r.purchasedAmount }))].sort((x, y) => (x.d || '9').localeCompare(y.d || '9')).map((x) => `<tr><td><b>${esc(x.t)}</b></td><td>${esc(x.sub)}</td><td>${x.d ? fmtDate(x.d) : '—'}</td><td>${money(x.a)}</td><td>${x.done ? 'Purchased' + (x.pa ? ' ' + money(x.pa) : '') : 'Needed'}</td></tr>`).join('')}</table>` : '<p class="sub">Nothing listed.</p>'}
${productionHtml(plan)}`;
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
