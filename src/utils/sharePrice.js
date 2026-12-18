// Latest share price from Yahoo Finance's public chart endpoint (unofficial: may stop working).
// Symbols are NSE by default: "RELIANCE" → RELIANCE.NS. A symbol with a dot is used as it is (e.g. TCS.BO).
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'sharePrices_v1';
export const yahooSymbol = (s) => {
  const t = String(s || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!t) return '';
  return t.includes('.') || t.startsWith('^') ? t : `${t}.NS`;
};

async function fetchOne(symbol) {
  const sym = yahooSymbol(symbol);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=1d&interval=1d`;
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const t = ctrl ? setTimeout(() => ctrl.abort(), 12000) : null;
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: ctrl ? ctrl.signal : undefined });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const j = await res.json();
    const meta = j && j.chart && j.chart.result && j.chart.result[0] && j.chart.result[0].meta;
    const price = meta && Number(meta.regularMarketPrice);
    if (!(price > 0)) throw new Error('No price');
    const prev = Number(meta.chartPreviousClose || meta.previousClose || 0) || null;
    return { price, prevClose: prev, currency: meta.currency || 'INR', at: Date.now() };
  } finally {
    if (t) clearTimeout(t);
  }
}

export async function cachedPrices() {
  try {
    return JSON.parse((await AsyncStorage.getItem(KEY)) || '{}');
  } catch (e) {
    return {};
  }
}

// { SYMBOL: { price, prevClose, at } } — keeps the last known price when a fetch fails
export async function fetchPrices(symbols) {
  const old = await cachedPrices();
  const out = { ...old };
  let failed = 0;
  await Promise.all(
    [...new Set(symbols.filter(Boolean).map((s) => s.trim().toUpperCase()))].map(async (s) => {
      try {
        out[s] = await fetchOne(s);
      } catch (e) {
        failed += 1;
      }
    })
  );
  await AsyncStorage.setItem(KEY, JSON.stringify(out)).catch(() => {});
  return { prices: out, failed };
}
