// Production plan: cycles, run time, raw material and delivery dates.
// Machines of the same kind work in parallel (count); products on one machine run one after another;
// a product made from another product in the same plan starts after that one is ready.

export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const fmtMin = (m) => {
  m = Math.round(m);
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h && r ? `${h} h ${r} min` : h ? `${h} h` : `${r} min`;
};
export const fmtQty = (n) => Number(n).toLocaleString('en-IN', { maximumFractionDigits: n < 10 ? 2 : 0 });
const pad = (n) => String(n).padStart(2, '0');
export const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fmtWhen = (d) => {
  const h = d.getHours();
  const m = d.getMinutes();
  const t = `${h % 12 || 12}${m ? ':' + pad(m) : ''} ${h < 12 ? 'am' : 'pm'}`;
  return `${DAYS[d.getDay()]} ${d.getDate()} ${d.toLocaleString('en', { month: 'short' })}, ${t}`;
};

// working calendar
function cal(plan) {
  const startMin = Math.round((Number(plan.dayStartH) || 8) * 60);
  const len = Math.max(30, Math.round((Number(plan.hoursPerDay) || 10) * 60));
  const off = plan.weeklyOff == null || plan.weeklyOff === '' ? null : Number(plan.weeklyOff);
  const isOff = (d) => off != null && d.getDay() === off;
  const dayOpen = (d) => {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, startMin);
    return x;
  };
  // move to the next working moment
  const norm = (t) => {
    let d = new Date(t);
    for (let i = 0; i < 400; i++) {
      const open = dayOpen(d);
      const close = new Date(open.getTime() + len * 60000);
      if (!isOff(d) && d < close) return d < open ? open : d;
      d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0);
    }
    return d;
  };
  const add = (t, mins) => {
    let d = norm(t);
    let left = mins;
    for (let i = 0; i < 2000 && left > 0; i++) {
      const close = new Date(dayOpen(d).getTime() + len * 60000);
      const room = (close - d) / 60000;
      if (left <= room) return new Date(d.getTime() + left * 60000);
      left -= room;
      d = norm(close);
    }
    return d;
  };
  return { norm, add, isOff, len };
}

export function runPlan(plan, products, machines) {
  const P = (id) => products.find((p) => p.id === id);
  const M = (id) => machines.find((m) => m.id === id);
  const c = cal(plan);
  const gap = Number(plan.gapMin) || 0;
  const [y, mo, da] = (plan.startDate || isoOf(new Date())).split('-').map(Number);
  const start = c.norm(new Date(y, mo - 1, da, 0, 0));
  const lines = (plan.lines || []).filter((l) => P(l.productId) && M(l.machineId) && Number(l.qty) > 0);
  const out = lines.map((l) => {
    const p = P(l.productId);
    const m = M(l.machineId);
    const mk = (m.makes || []).find((x) => x.productId === p.id);
    const cycleMin = mk ? Number(mk.cycleMin) || 0 : 0;
    const cap = Number(m.capacity) || 0;
    const count = Math.max(1, Number(m.count) || 1);
    const cycles = cap ? Math.ceil(Number(l.qty) / cap) : 0;
    const rounds = Math.ceil(cycles / count);
    const runMin = rounds * cycleMin + Math.max(0, rounds - 1) * gap;
    const raws = (p.raws || []).map((r) => {
      const yieldPct = Number(r.yield) || 100;
      return { name: r.name, unit: r.unit || p.unit || '', productId: r.productId || null, yieldPct, qty: (Number(l.qty) * 100) / yieldPct };
    });
    const problems = [];
    if (!cap) problems.push(`${m.name} has no capacity`);
    if (!mk) problems.push(`${m.name} has no cycle time for ${p.name}`);
    return { line: l, product: p, machine: m, qty: Number(l.qty), cap, count, cycleMin, cycles, rounds, runMin, raws, problems };
  });
  // dependencies: a raw material that is another product of this plan
  out.forEach((r) => {
    r.deps = out.filter((o) => o !== r && r.raws.some((x) => (x.productId && x.productId === o.product.id) || (x.name || '').trim().toLowerCase() === o.product.name.trim().toLowerCase()));
  });
  // schedule
  const free = {};
  const done = new Set();
  let guard = 0;
  while (done.size < out.length && guard++ < 50) {
    out.forEach((r) => {
      if (done.has(r) || r.deps.some((d) => !done.has(d))) return;
      let t = free[r.machine.id] || start;
      r.deps.forEach((d) => {
        if (d.end > t) t = d.end;
      });
      r.start = c.norm(t);
      r.end = r.runMin ? c.add(r.start, r.runMin) : r.start;
      free[r.machine.id] = gap ? c.add(r.end, gap) : r.end;
      done.add(r);
    });
  }
  out.forEach((r) => {
    if (!r.start) {
      r.start = start;
      r.end = start;
      r.problems.push('Products depend on each other in a loop');
    }
  });
  // raw material totals
  const rawMap = {};
  out.forEach((r) =>
    r.raws.forEach((x) => {
      const k = (x.name || '').trim().toLowerCase() + '|' + x.unit;
      rawMap[k] = rawMap[k] || { name: x.name, unit: x.unit, qty: 0, madeHere: null };
      rawMap[k].qty += x.qty;
      const made = out.find((o) => (x.productId && o.product.id === x.productId) || o.product.name.trim().toLowerCase() === (x.name || '').trim().toLowerCase());
      if (made) rawMap[k].madeHere = made.qty;
    })
  );
  const raws = Object.values(rawMap);
  const delivery = out.reduce((t, r) => (r.end > t ? r.end : t), start);
  // working days used
  let days = 0;
  if (out.length) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    const last = isoOf(delivery);
    for (let i = 0; i < 1000; i++) {
      if (!c.isOff(d)) days++;
      if (isoOf(d) >= last) break;
      d.setDate(d.getDate() + 1);
    }
  }
  const totalCycles = out.reduce((t, r) => t + r.cycles, 0);
  const runMin = out.length ? (delivery - start) / 60000 : 0;
  return { start, delivery, days, lines: out, raws, totalCycles, machineMin: out.reduce((t, r) => t + r.runMin * 1, 0), spanMin: runMin, problems: out.flatMap((r) => r.problems) };
}
