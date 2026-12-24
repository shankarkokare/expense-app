// Understanding spoken answers (English & Marathi). Every function takes the recogniser's
// alternatives (array of strings) and returns the value, or null when it isn't understood.

const DEV_DIGITS = { '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9' };
export const norm = (s) =>
  String(s || '')
    .replace(/[०-९]/g, (d) => DEV_DIGITS[d])
    .toLowerCase()
    .replace(/[.,!?।'"’]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const hasWord = (text, w) => {
  const t = ` ${text} `;
  return t.includes(` ${w} `) || (/[^\x00-\x7F]/.test(w) && text.includes(w)); // Devanagari: substring is fine
};
const anyWord = (text, words) => words.some((w) => hasWord(text, norm(w)));

export const WORDS = {
  yes: ['yes', 'yeah', 'yep', 'yup', 'sure', 'ok', 'okay', 'haan', 'han', 'ha', 'ho', 'hoy', 'correct', 'right', 'submit', 'confirm', 'होय', 'हो', 'हां', 'हा', 'ठीक', 'चालेल', 'बरोबर', 'सबमिट'],
  no: ['no', 'nope', 'nah', 'not', 'nahi', 'nahin', 'nako', 'नाही', 'नको', 'नहीं'],
  stop: ['stop', 'cancel', 'exit', 'quit', 'close', 'band', 'थांब', 'थांबा', 'बंद', 'रद्द'],
  skip: ['skip', 'next', 'later', 'pudhe', 'पुढे', 'नंतर', 'स्किप'],
  none: ['none', 'nobody', 'no one', 'no vendor', 'nothing', 'skip', 'no', 'नाही', 'कोणी नाही', 'काही नाही', 'नको'],
  other: ['something else', 'other', 'else', 'different', 'दुसरे', 'दुसरं', 'इतर', 'वेगळे'],
  approve: ['approve', 'approved', 'accept', 'mark approved', 'manjur', 'मंजूर', 'मान्य', 'अप्रूव', 'अप्रुव'],
  reject: ['reject', 'rejected', 'decline', 'deny', 'namanjur', 'नामंजूर', 'नाकार', 'रिजेक्ट', 'अमान्य'],
  open: ['open', 'show', 'details', 'see', 'उघडा', 'उघड', 'दाखवा', 'दाखव', 'बघू', 'पहा'],
  selfPay: ['i will pay', "i'll pay", 'i paid', 'myself', 'me', 'self', 'मी भरतो', 'मी भरते', 'मी भरले', 'स्वतः', 'मी'],
};

export const isStop = (alts) => alts.some((a) => anyWord(norm(a), WORDS.stop));

export function yesNo(alts) {
  for (const a of alts) {
    const t = norm(a);
    // "नाही" / "no" wins over a "yes" inside the same answer ("नाही, हो नको")
    if (anyWord(t, WORDS.no)) return false;
    if (anyWord(t, WORDS.yes)) return true;
  }
  return null;
}

// ---------- sound-alike keys: "आरव" and "Aarav" → "arav", "रमेश" and "Ramesh" → "ramesh" ----------
const V = { अ: 'a', आ: 'aa', इ: 'i', ई: 'ee', उ: 'u', ऊ: 'oo', ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au', ऑ: 'o', ऋ: 'ru' };
const M = { 'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o', 'ृ': 'ru', 'ॅ': 'e' };
const C = {
  क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'n', च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'n', ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n',
  त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n', प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm', य: 'y', र: 'r', ल: 'l', ळ: 'l', व: 'v', श: 'sh', ष: 'sh', स: 's', ह: 'h',
};
function translit(word) {
  let out = '';
  const ch = [...word];
  for (let i = 0; i < ch.length; i++) {
    const c = ch[i];
    if (V[c]) out += V[c];
    else if (C[c]) {
      out += C[c];
      const n = ch[i + 1];
      if (n === '्') i += 1; // no vowel
      else if (n && M[n]) {
        out += M[n];
        i += 1;
      } else if (i < ch.length - 1) out += 'a'; // inherent vowel, dropped at the end of a word
    } else if (c === 'ं' || c === 'ँ') out += 'n';
    else if (c === 'ः') out += 'h';
    else if (!/[\u0900-\u097F]/.test(c)) out += c;
  }
  return out;
}
// same simplification for both spellings
export function soundKey(s) {
  return norm(s)
    .split(' ')
    .map((w) => (/[\u0900-\u097F]/.test(w) ? translit(w) : w))
    .join(' ')
    .replace(/aa/g, 'a')
    .replace(/ee|ii/g, 'i')
    .replace(/oo|uu/g, 'u')
    .replace(/w/g, 'v')
    .replace(/ph/g, 'f')
    .replace(/z/g, 'j')
    .replace(/([a-z])\1+/g, '$1')
    .replace(/[^a-z0-9 ]/g, '')
    .trim();
}

// Similarity 0..1 (Latin: edit distance; Devanagari: substring)
function lev(a, b) {
  const m = a.length;
  const n = b.length;
  if (!m || !n) return Math.max(m, n);
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}
export function sim(text, word) {
  const t = norm(text);
  const w = norm(word);
  if (!t || !w) return 0;
  if (t === w) return 1;
  if (hasWord(t, w)) return 0.95;
  if (w.length >= 4 && t.includes(w)) return 0.9;
  if (t.length >= 4 && w.includes(t)) return 0.85;
  // compare word by word (also by sound, so Marathi and English spellings match): "ramesh patil"
  const tk = soundKey(t);
  const wk = soundKey(w);
  if (tk && wk && (tk === wk || ` ${tk} `.includes(` ${wk} `))) return 0.9;
  let best = 0;
  for (const tw of [...t.split(' '), ...tk.split(' ')]) for (const ww of [...w.split(' '), ...wk.split(' ')]) if (tw.length >= 3 && ww.length >= 3) best = Math.max(best, 1 - lev(tw, ww) / Math.max(tw.length, ww.length));
  return best * 0.85;
}

// options: [{ key, label, words?: [] }] → the best option key, or null
export function pickOption(alts, options, min = 0.62) {
  let best = null;
  let score = 0;
  alts.forEach((a) =>
    options.forEach((o) =>
      [o.label, ...(o.words || [])].forEach((w) => {
        const s = sim(a, w);
        if (s > score) {
          score = s;
          best = o.key;
        }
      })
    )
  );
  // "option 2" / "number two" / "दोन नंबर"
  if (score < min) {
    const n = spokenNumber(alts);
    if (n && n >= 1 && n <= options.length && Number.isInteger(n) && options.length > 1) return options[n - 1].key;
  }
  return score >= min ? best : null;
}

// ---------- numbers ----------
const UNITS_EN = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const MR_SMALL = { शून्य: 0, एक: 1, दोन: 2, तीन: 3, चार: 4, पाच: 5, सहा: 6, सात: 7, आठ: 8, नऊ: 9, दहा: 10, वीस: 20, तीस: 30, चाळीस: 40, पन्नास: 50, साठ: 60, सत्तर: 70, ऐंशी: 80, नव्वद: 90, शंभर: 100, दीड: 1.5, अडीच: 2.5, अकरा: 11, बारा: 12, तेरा: 13, चौदा: 14, पंधरा: 15, सोळा: 16, सतरा: 17, अठरा: 18, एकोणीस: 19, पंचवीस: 25, पाऊण: 0.75, सव्वा: 1.25 };
const SCALE = { hundred: 100, thousand: 1000, k: 1000, lakh: 100000, lac: 100000, lakhs: 100000, crore: 10000000, शे: 100, शंभर: 100, हजार: 1000, लाख: 100000, कोटी: 10000000 };

function wordsToNumber(t) {
  let total = 0;
  let cur = 0;
  let seen = false;
  for (const raw of t.split(' ')) {
    const w = raw.replace(/rupees?|rs|रुपये|रुपया|₹/g, '');
    if (!w) continue;
    if (/^\d+(\.\d+)?$/.test(w)) {
      cur += Number(w);
      seen = true;
    } else if (w in UNITS_EN) {
      cur += UNITS_EN[w];
      seen = true;
    } else if (w in MR_SMALL && !(w in SCALE)) {
      cur += MR_SMALL[w];
      seen = true;
    } else if (w in SCALE) {
      const s = SCALE[w];
      if (s === 100) cur = (cur || 1) * 100;
      else {
        total += (cur || 1) * s;
        cur = 0;
      }
      seen = true;
    } else if (w.endsWith('शे') && MR_SMALL[w.slice(0, -2)] != null) {
      cur += MR_SMALL[w.slice(0, -2)] * 100; // पाचशे = 500, दोनशे = 200
      seen = true;
    } else if (/^\d+शे$/.test(w)) {
      cur += Number(w.replace('शे', '')) * 100;
      seen = true;
    } else if (/^\d+(k|हजार)$/.test(w)) {
      total += Number(w.replace(/k|हजार/, '')) * 1000;
      seen = true;
    }
  }
  return seen ? total + cur : null;
}

export function spokenNumber(alts) {
  for (const a of alts) {
    const t = norm(String(a || '').replace(/(\d)[,\s](?=\d{3}\b)/g, '$1'));
    const n = wordsToNumber(t);
    if (n != null && n > 0) return Math.round(n * 100) / 100;
  }
  return null;
}

// ---------- dates ----------
const MONTHS = [
  ['jan', 'january', 'जानेवारी'],
  ['feb', 'february', 'फेब्रुवारी'],
  ['mar', 'march', 'मार्च'],
  ['apr', 'april', 'एप्रिल'],
  ['may', 'मे'],
  ['jun', 'june', 'जून'],
  ['jul', 'july', 'जुलै'],
  ['aug', 'august', 'ऑगस्ट'],
  ['sep', 'sept', 'september', 'सप्टेंबर'],
  ['oct', 'october', 'ऑक्टोबर'],
  ['nov', 'november', 'नोव्हेंबर'],
  ['dec', 'december', 'डिसेंबर'],
];
const pad = (x) => String(x).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function spokenDate(alts, now = new Date()) {
  for (const a of alts) {
    const t = norm(a);
    if (anyWord(t, ['today', 'aaj', 'आज'])) return iso(now);
    if (anyWord(t, ['day before yesterday', 'परवा'])) return iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2));
    if (anyWord(t, ['yesterday', 'kal', 'काल'])) return iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
    const slash = t.match(/\b(\d{1,2})[/\-](\d{1,2})(?:[/\-](\d{2,4}))?\b/);
    let day = null;
    let mon = null;
    let year = null;
    if (slash) {
      day = Number(slash[1]);
      mon = Number(slash[2]) - 1;
      if (slash[3]) year = Number(slash[3].length === 2 ? '20' + slash[3] : slash[3]);
    } else {
      const words = t.split(' ');
      words.forEach((w) => {
        const mi = MONTHS.findIndex((m) => m.includes(w));
        if (mi >= 0) mon = mi;
        const dm = w.match(/^(\d{1,2})(st|nd|rd|th|ला|ली|तारीख)?$/);
        if (dm && Number(dm[1]) >= 1 && Number(dm[1]) <= 31 && day == null) day = Number(dm[1]);
        if (/^\d{4}$/.test(w)) year = Number(w);
      });
      if (day == null) {
        const n = wordsToNumber(t.replace(/tarikh|तारीख/g, ''));
        if (n && n >= 1 && n <= 31 && Number.isInteger(n)) day = n;
      }
    }
    if (day == null) continue;
    if (mon == null) mon = now.getMonth();
    if (year == null) year = now.getFullYear();
    let d = new Date(year, mon, day);
    if (d.getMonth() !== mon) continue; // 31 Feb
    // a date that hasn't come yet means last year / last month
    if (d > now) d = slash || t.match(/[a-z]{3}|[^\x00-\x7F]{3}/) ? new Date(year - 1, mon, day) : new Date(year, mon - 1, day);
    return iso(d);
  }
  return null;
}

// Free text: the first non-empty answer
export const freeText = (alts) => (alts.find((a) => String(a || '').trim()) || '').trim() || null;
