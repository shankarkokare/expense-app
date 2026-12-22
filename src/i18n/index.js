// Marathi / English. Text is translated where it is shown (see ./Text.js), so the code keeps English text.
// Keys are the English text; "{0}" marks a value inside a sentence. In Marathi, digits are shown as ०-९.
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import MR from './mr';
import WORDS from './words';

let lang = 'en';
const listeners = new Set();
const cache = new Map();
export const LANGS = [
  { key: 'en', label: 'English' },
  { key: 'mr', label: 'मराठी' },
];
export const getLang = () => lang;
export const isMr = () => lang === 'mr';
export function setLang(l) {
  const next = l === 'mr' ? 'mr' : 'en';
  if (next === lang) return;
  lang = next;
  cache.clear();
  AsyncStorage.setItem('appLang', next).catch(() => {});
  listeners.forEach((f) => f(next));
}
export const onLang = (f) => (listeners.add(f), () => listeners.delete(f));
export const loadSavedLang = () =>
  AsyncStorage.getItem('appLang')
    .then((l) => l && setLang(l))
    .catch(() => {});

const DIG = '०१२३४५६७८९';
export const mrDigits = (s) => String(s).replace(/[0-9]/g, (d) => DIG[d]);

// sentence patterns: "Paid {0} of {1}" -> regex
const esc = (s) => s.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
const PATS = Object.keys(MR)
  .filter((k) => /\{\d+\}/.test(k))
  .map((k) => {
    const order = [];
    const re = new RegExp('^' + esc(k).replace(/\{(\d+)\}/g, (m, n) => (order.push(Number(n)), '([\\s\\S]+?)')) + '$');
    return { k, re, order, lit: k.replace(/\{\d+\}/g, '').length };
  })
  .sort((a, b) => b.lit - a.lit);

const DATE_WORDS = {
  January: 'जानेवारी', February: 'फेब्रुवारी', March: 'मार्च', April: 'एप्रिल', May: 'मे', June: 'जून', July: 'जुलै', August: 'ऑगस्ट', September: 'सप्टेंबर', October: 'ऑक्टोबर', November: 'नोव्हेंबर', December: 'डिसेंबर',
  Jan: 'जाने', Feb: 'फेब्रु', Mar: 'मार्च', Apr: 'एप्रि', Jun: 'जून', Jul: 'जुलै', Aug: 'ऑग', Sep: 'सप्टें', Sept: 'सप्टें', Oct: 'ऑक्टो', Nov: 'नोव्हें', Dec: 'डिसें',
  JAN: 'जाने', FEB: 'फेब्रु', MAR: 'मार्च', APR: 'एप्रि', MAY: 'मे', JUN: 'जून', JUL: 'जुलै', AUG: 'ऑग', SEP: 'सप्टें', OCT: 'ऑक्टो', NOV: 'नोव्हें', DEC: 'डिसें',
  Monday: 'सोमवार', Tuesday: 'मंगळवार', Wednesday: 'बुधवार', Thursday: 'गुरुवार', Friday: 'शुक्रवार', Saturday: 'शनिवार', Sunday: 'रविवार',
  Mon: 'सोम', Tue: 'मंगळ', Wed: 'बुध', Thu: 'गुरु', Fri: 'शुक्र', Sat: 'शनि', Sun: 'रवि',
  am: 'सकाळी', pm: 'सायं', AM: 'सकाळी', PM: 'सायं',
};
const DATE_RE = new RegExp('\\b(' + Object.keys(DATE_WORDS).sort((a, b) => b.length - a.length).join('|') + ')\\b', 'g');
// Marathi names the admin typed for names people use (expense titles, items, events): lowercase English → Marathi
let CUSTOM = {};
export function setCustomNames(map) {
  const next = {};
  Object.entries(map || {}).forEach(([k, v]) => v && (next[String(k).trim().toLowerCase()] = String(v).trim()));
  CUSTOM = next;
  cache.clear();
}
export const customNames = () => CUSTOM;
// a name translated word by word (only when every word is known): "Natural sand" → "नैसर्गिक वाळू"
export function wordByWord(s) {
  const parts = s.split(/(\s+|[,()/+]|-(?=\s)|\d+(?:\.\d+)?)/).filter((x) => x != null && x !== '');
  let any = false;
  const out = parts.map((p) => {
    if (!/[A-Za-z]/.test(p)) return p;
    const w = p.toLowerCase();
    const hit = CUSTOM[w] ?? WORDS[w] ?? (w.endsWith('s') ? WORDS[w.slice(0, -1)] : undefined);
    if (hit == null) return null;
    any = true;
    return hit;
  });
  if (!any || out.includes(null)) return null;
  return out.join('').replace(/\s{2,}/g, ' ').trim();
}
const SUFFIX = /(\s*[*:?!.…›]+|\s+\(optional\))$/;
function lookup(s, depth) {
  if (MR[s] != null) return MR[s];
  const low = s.toLowerCase();
  if (CUSTOM[low] != null) return CUSTOM[low];
  // trailing " *", ":", "…" etc.
  const m = s.match(SUFFIX);
  if (m && s.length > m[0].length) {
    const base = s.slice(0, -m[0].length);
    if (MR[base] != null) return MR[base] + (m[0].trim() === '(optional)' ? ' (' + MR.optional + ')' : m[0]);
  }
  if (depth > 2) return null;
  for (const p of PATS) {
    const r = p.re.exec(s);
    if (r) {
      const vals = {};
      p.order.forEach((n, i) => (vals[n] = trText(r[i + 1], depth + 1)));
      return MR[p.k].replace(/\{(\d+)\}/g, (x, n) => (vals[n] != null ? vals[n] : x));
    }
  }
  // "Invested · ₹500 · Shankar": translate each part
  for (const sep of [' · ', ' — ', ' - ', ': ', ', ', ' / ', ' • ']) {
    if (s.includes(sep)) {
      const parts = s.split(sep);
      const tr = parts.map((x) => trText(x, depth + 1));
      if (tr.some((x, i) => x !== parts[i])) return tr.join(sep);
    }
  }
  // dates: "22 Dec 2026", "Tuesday, 22 December", "05:30 pm"
  if (DATE_RE.test(s)) {
    const d = s.replace(DATE_RE, (w) => DATE_WORDS[w] || DATE_WORDS[w.toLowerCase()] || w);
    DATE_RE.lastIndex = 0;
    if (!/[A-Za-z]/.test(d)) return d;
  }
  DATE_RE.lastIndex = 0;
  // names people typed: word by word when every word is known
  if (s.length <= 60) return wordByWord(s);
  return null;
}
// translate one piece of text (keeps leading / trailing spaces); English: unchanged
export function trText(s, depth = 0) {
  if (lang === 'en' || typeof s !== 'string' || !/[A-Za-z]/.test(s)) return s;
  const key = s.trim();
  const hit = cache.get(s);
  if (hit !== undefined) return hit;
  const r = lookup(key, depth);
  const out = r == null ? s : s.replace(key, r);
  if (cache.size > 6000) cache.clear();
  cache.set(s, out);
  return out;
}
// what the user sees: translated, with Marathi digits
export const t = (s, vars) => {
  let x = s;
  if (vars) x = String(s).replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
  if (lang === 'en' || x == null) return x;
  return mrDigits(trText(String(x)));
};

// PDFs / HTML: translate the text between tags (not styles, scripts or attributes)
export function translateHtml(html) {
  if (lang === 'en') return html;
  return String(html)
    .split(/(<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>)/)
    .map((chunk, i) => (i % 2 ? chunk : chunk.replace(/>([^<>]+)</g, (m, txt) => '>' + (/[A-Za-z0-9]/.test(txt) ? mrDigits(trText(txt.replace(/&amp;/g, '&')).replace(/&(?![a-z#]+;)/g, '&amp;')) : txt) + '<')))
    .join('');
}

// Alerts: title, message and button labels
const origAlert = Alert.alert;
Alert.alert = (title, message, buttons, options) =>
  origAlert(t(title), message != null ? t(message) : message, Array.isArray(buttons) ? buttons.map((b) => ({ ...b, text: t(b.text) })) : buttons, options);
