// "4 bag DAP for onion Kholag and 2 bag urea for sugarcane Varacha mala"
//  → [{ itemName: 'DAP', qty: 4, unit: 'Bag', crop: <onion at Kholag> }, { itemName: 'Urea', qty: 2, unit: 'Bag', crop: <sugarcane at Varacha mala> }]
import { norm, sim, spokenNumber } from './parse';

const SPLIT = /\s+(?:and|आणि|आणी|अन|व|तसेच|plus|then|मग)\s+|[,;]+/i;
const UNITS = [
  { unit: 'Bag', words: ['bag', 'bags', 'पोती', 'पोते', 'पोत्या', 'पोतं', 'गोणी', 'गोण्या', 'बॅग', 'बॅगा', 'बॅग्स', 'थैली', 'थैल्या'] },
  { unit: 'Kg', words: ['kg', 'kgs', 'kilo', 'kilos', 'किलो', 'केजी'] },
  { unit: 'Litre', words: ['litre', 'liter', 'litres', 'liters', 'लिटर'] },
  { unit: 'Ton', words: ['ton', 'tonne', 'टन'] },
];
// fertilizer names as people say them → a name to look for in the fertilizer list
export const FERT_ALIASES = [
  { name: 'DAP', words: ['dap', 'd a p', 'डीएपी', 'डी ए पी', 'डिएपी', 'डीपी', 'डी.ए.पी'] },
  { name: 'Urea', words: ['urea', 'uria', 'yuria', 'area', 'युरिया', 'यूरिया', 'युरीया', 'उरिया'] },
  { name: 'Potash', words: ['potash', 'mop', 'पोटॅश', 'पोटाश', 'पोटॅश'] },
  { name: 'SSP', words: ['ssp', 'super phosphate', 'superphosphate', 'सुपर फॉस्फेट', 'सिंगल सुपर', 'एसएसपी'] },
  { name: '10:26:26', words: ['10 26 26', '102626', 'दहा सव्वीस सव्वीस'] },
  { name: '19:19:19', words: ['19 19 19', '191919', 'एकोणीस एकोणीस एकोणीस'] },
  { name: '12:32:16', words: ['12 32 16', '123216'] },
  { name: 'NPK', words: ['npk', 'एनपीके'] },
  { name: 'Compost', words: ['compost', 'कंपोस्ट', 'शेणखत', 'manure'] },
];
const hasAny = (t, words) => words.some((w) => ` ${t} `.includes(` ${norm(w)} `) || (/[^\x00-\x7F]/.test(w) && t.includes(norm(w))));
const best = (seg, opts, wordsOf) => {
  let top = null;
  let score = 0;
  opts.forEach((o) =>
    wordsOf(o).forEach((w) => {
      if (!w) return;
      const s = sim(seg, w);
      if (s > score) {
        score = s;
        top = o;
      }
    })
  );
  return { top, score };
};

// crops: [{ id, cropName, farmName, … , words: { crop: [...], farm: [...] } }]; fertilizers: [{ key, label, defaultRate, unit }]
export function parseFarmLines(alts, { crops = [], fertilizers = [] }) {
  let bestLines = [];
  for (const alt of alts) {
    const text = norm(alt).replace(/(\d)(?=[^\d\s:])/g, '$1 '); // "4बॅग" → "4 बॅग"
    const segs = text.split(SPLIT).map((s) => s.trim()).filter(Boolean);
    const lines = [];
    for (const seg of segs) {
      // fertilizer: an alias, else the closest fertilizer in the list
      const alias = FERT_ALIASES.find((a) => hasAny(seg, a.words));
      let fert = null;
      if (alias) fert = fertilizers.find((f) => sim(f.label, alias.name) >= 0.85 || norm(f.label).replace(/[^a-z0-9]/g, '').includes(norm(alias.name).replace(/[^a-z0-9]/g, ''))) || null;
      if (!fert && fertilizers.length) {
        const b = best(seg, fertilizers, (f) => [f.label, f.mr]);
        if (b.score >= 0.8) fert = b.top;
      }
      const itemName = fert ? fert.label : alias ? alias.name : null;
      if (!itemName) continue;
      // crop: crop name and farm name both count
      let crop = null;
      if (crops.length) {
        let top = null;
        let score = 0;
        crops.forEach((c) => {
          const cs = Math.max(0, ...c.words.crop.map((w) => (w ? sim(seg, w) : 0)));
          const fs = Math.max(0, ...c.words.farm.map((w) => (w ? sim(seg, w) : 0)));
          const s = (cs >= 0.62 ? cs : 0) + (fs >= 0.62 ? fs : 0);
          if (s > score) {
            score = s;
            top = c;
          }
        });
        crop = top;
      }
      // quantity and unit
      const u = UNITS.find((x) => hasAny(seg, x.words));
      const withoutFert = alias && /\d/.test(alias.name) ? seg.replace(alias.words.map(norm).find((w) => seg.includes(w)) || '', ' ') : seg;
      const qty = spokenNumber([withoutFert.split(/\s+(?:for|साठी|ला|च्या)\s+/)[0]]);
      lines.push({ itemName, itemId: fert ? fert.key : null, qty: qty || null, unit: u ? u.unit : fert && fert.unit ? fert.unit : qty ? 'Bag' : '', rate: fert && fert.defaultRate ? Number(fert.defaultRate) : null, crop });
    }
    if (lines.length > bestLines.length) bestLines = lines;
  }
  return bestLines;
}
