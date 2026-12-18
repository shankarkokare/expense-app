// Line items on an expense request: item + quantity × rate (or a typed amount), grouped by crop.
const r2 = (x) => Math.round(x * 100) / 100;
let seq = 0;
export const newKey = () => `k${Date.now()}_${seq++}`;

export const blankLine = () => ({ key: newKey(), itemId: null, itemName: '', qty: '', unit: '', rate: '', amount: '', workId: null, workName: '', pumps: '', mlPerPump: '' });
export const blankSection = (crop = null) => ({ key: newKey(), crop, lines: [blankLine()] });

// quantity × rate when both are given, otherwise the typed amount
export function lineAmount(l) {
  const q = Number(l.qty);
  const r = Number(l.rate);
  if (q > 0 && r > 0) return r2(q * r);
  return Number(l.amount) > 0 ? r2(Number(l.amount)) : 0;
}

// Insecticide: pumps × ml per pump
export const pumpsMl = (l) => (Number(l.pumps) > 0 && Number(l.mlPerPump) > 0 ? r2(Number(l.pumps) * Number(l.mlPerPump)) : 0);
// Modes whose total is typed separately (no prices on the lines)
export const usesManualTotal = (mode, sections) =>
  mode === 'amount' || mode === 'text' || mode === 'goodsQty' || mode === 'pumps' || (mode === 'goods' && !allPriced(sections));
const allPriced = (sections) => sections.every((s) => s.lines.every((l) => Number(l.qty) > 0 && Number(l.rate) > 0));

export const sectionsTotal = (sections) => r2(sections.reduce((t, s) => t + s.lines.reduce((u, l) => u + lineAmount(l), 0), 0));

// Total for the request in any mode
export function computeTotal(sections, mode = 'item', manualTotal = '') {
  if (usesManualTotal(mode, sections)) return Number(manualTotal) > 0 ? r2(Number(manualTotal)) : 0;
  return sectionsTotal(sections);
}

// First problem found, or null
export function sectionsError(sections, { itemWord = 'item', mode = 'item', manualTotal = '' } = {}) {
  if (mode === 'amount') return Number(manualTotal) > 0 ? null : 'Enter the amount.';
  if (mode === 'text') return String(sections[0]?.lines[0]?.itemName || '').trim() ? null : 'Write the details of what is needed.';
  if (mode === 'pumps' || mode === 'goods' || mode === 'goodsQty') {
    let n = 0;
    for (const s of sections)
      for (const l of s.lines) {
        n += 1;
        const label = sections.length > 1 || s.lines.length > 1 ? ` (line ${n})` : '';
        if (!String(l.itemName || '').trim()) return `Choose or type the ${itemWord}${label}.`;
        if (mode === 'pumps' && !pumpsMl(l)) return `Enter number of pumps and ml per pump for ${l.itemName}${label}.`;
        if (mode !== 'pumps' && !(Number(l.qty) > 0)) return `Enter the quantity for ${l.itemName}${label}.`;
      }
    if (mode !== 'pumps' && !(computeTotal(sections, mode, manualTotal) > 0)) return 'Enter the total amount.';
    return null;
  }
  return itemsError(sections, { itemWord, mode });
}

function itemsError(sections, { itemWord, mode }) {
  let n = 0;
  for (const s of sections) {
    for (const l of s.lines) {
      n += 1;
      const label = sections.length > 1 || s.lines.length > 1 ? ` (line ${n})` : '';
      if (mode === 'labour') {
        if (!String(l.itemName || '').trim()) return `Enter the labour name${label}.`;
        if (!String(l.workName || '').trim()) return `Choose the work done by ${l.itemName}${label}.`;
        if (!(lineAmount(l) > 0)) return `Enter charge per day and days worked, or the amount, for ${l.itemName}${label}.`;
        continue;
      }
      if (!String(l.itemName || '').trim()) return `Choose or type the ${itemWord}${label}.`;
      if (!(lineAmount(l) > 0)) return `Enter quantity and rate, or the amount, for ${l.itemName}${label}.`;
    }
  }
  return sectionsTotal(sections) > 0 ? null : 'Total amount must be more than zero.';
}

// Saved on the expense
export function flattenItems(sections, mode = 'item') {
  if (mode === 'amount') return [];
  if (mode === 'text') {
    const t = String(sections[0]?.lines[0]?.itemName || '').trim();
    return t ? [{ itemName: t, quantity: null, unit: '', rate: null, amount: 0, cropId: null, cropName: null, farmId: null, farmName: null }] : [];
  }
  const priced = !usesManualTotal(mode, sections);
  return sections.flatMap((s) =>
    s.lines.map((l) => ({
      cropId: s.crop ? s.crop.id : null,
      cropName: s.crop ? s.crop.cropName : null,
      farmId: s.crop ? s.crop.farmId : null,
      farmName: s.crop ? `${s.crop.farmName} (${s.crop.farmCode})` : null,
      itemId: l.itemId || null,
      itemName: String(l.itemName).trim(),
      quantity: mode === 'pumps' ? pumpsMl(l) : Number(l.qty) > 0 ? Number(l.qty) : null,
      unit: mode === 'pumps' ? 'ml' : String(l.unit || '').trim(),
      rate: mode !== 'pumps' && mode !== 'goodsQty' && Number(l.rate) > 0 ? Number(l.rate) : null,
      amount: priced ? lineAmount(l) : mode === 'goods' && Number(l.qty) > 0 && Number(l.rate) > 0 ? lineAmount(l) : 0,
      ...(mode === 'pumps' ? { pumps: Number(l.pumps), mlPerPump: Number(l.mlPerPump) } : {}),
      ...(String(l.workName || '').trim() ? { workId: l.workId || null, workName: String(l.workName).trim() } : {}),
    }))
  );
}

export const uniqueCrops = (sections) => {
  const m = new Map();
  sections.forEach((s) => s.crop && m.set(s.crop.id, s.crop));
  return [...m.values()];
};

// e.g. "Fertilizer: Urea, DAP · 2 crops"
export function autoTitle(items, typeLabel) {
  if (!items.length) return typeLabel || 'Expense';
  const isLabour = items.some((i) => i.workName);
  const names = isLabour ? [...new Set(items.map((i) => i.workName))] : [...new Set(items.map((i) => i.itemName))];
  if (isLabour) names.push(`${items.length} labourer${items.length > 1 ? "s" : ""}`);
  const crops = new Set(items.map((i) => i.cropId).filter(Boolean)).size;
  let t = (typeLabel ? `${typeLabel}: ` : '') + names.join(', ');
  if (crops > 1) t += ` · ${crops} crops`;
  return t.length > 90 ? t.slice(0, 87) + '…' : t;
}

// Part of an expense that belongs to a crop / farm (uses line items when present;
// scaled if the amount actually paid differs from the requested total)
function share(e, match, spent) {
  if (Array.isArray(e.items) && e.items.length) {
    const sum = e.items.reduce((t, i) => t + Number(i.amount || 0), 0);
    if (!(sum > 0)) {
      // lines without prices: split by quantity (e.g. ml of insecticide), else by line
      const q = e.items.reduce((t, i) => t + Number(i.quantity || 0), 0);
      if (q > 0 && e.items.every((i) => Number(i.quantity) > 0)) return r2((e.items.filter(match).reduce((t, i) => t + Number(i.quantity), 0) / q) * spent);
      return r2((e.items.filter(match).length / e.items.length) * spent);
    }
    const part = e.items.filter(match).reduce((t, i) => t + Number(i.amount || 0), 0);
    return r2((part * spent) / sum);
  }
  return null;
}
export function cropShare(e, cropId, spent) {
  const s = share(e, (i) => i.cropId === cropId, spent);
  if (s !== null) return s;
  return e.cropId === cropId || (e.cropIds || []).includes(cropId) ? spent : 0;
}
export function farmShare(e, farmId, spent) {
  const s = share(e, (i) => i.farmId === farmId, spent);
  if (s !== null) return s;
  return e.farmId === farmId || (e.farmIds || []).includes(farmId) ? spent : 0;
}
