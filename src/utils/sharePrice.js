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

// ---------- price history (for the value chart and the small per-share charts) ----------
export const PERIODS = [
  { key: '1W', range: '5d', interval: '1h', label: 'this week' },
  { key: '1M', range: '1mo', interval: '1d', label: 'this month' },
  { key: '6M', range: '6mo', interval: '1d', label: 'in 6 months' },
  { key: '1Y', range: '1y', interval: '1d', label: 'this year' },
  { key: 'All', range: '5y', interval: '1wk', label: 'in 5 years' },
];
const HKEY = (sym, range) => `shareHist_v1_${sym}_${range}`;
// [[time ms, close], ...] — cached for 30 minutes, last cached copy if the fetch fails
export async function fetchHistory(symbol, periodKey = '6M') {
  const p = PERIODS.find((x) => x.key === periodKey) || PERIODS[2];
  const sym = String(symbol || '').trim().toUpperCase();
  if (!sym) return [];
  let cached = null;
  try {
    cached = JSON.parse((await AsyncStorage.getItem(HKEY(sym, p.range))) || 'null');
  } catch (e) {}
  if (cached && Date.now() - cached.at < 30 * 60 * 1000) return cached.pts;
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol(sym))}?range=${p.range}&interval=${p.interval}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const j = await res.json();
    const r = j && j.chart && j.chart.result && j.chart.result[0];
    const ts = (r && r.timestamp) || [];
    const cl = (r && r.indicators && r.indicators.quote && r.indicators.quote[0] && r.indicators.quote[0].close) || [];
    const pts = ts.map((t, i) => [t * 1000, Number(cl[i])]).filter((x) => x[1] > 0);
    if (!pts.length) throw new Error('No history');
    await AsyncStorage.setItem(HKEY(sym, p.range), JSON.stringify({ at: Date.now(), pts })).catch(() => {});
    return pts;
  } catch (e) {
    return cached ? cached.pts : [];
  }
}

// Value of today's holdings over time: sum of qty × close (holdings without a symbol count at cost)
export function valueSeries(holdings, hist) {
  const withSym = holdings.filter((h) => h.symbol && (hist[h.symbol.toUpperCase()] || []).length);
  if (!withSym.length) return [];
  const base = withSym.map((h) => hist[h.symbol.toUpperCase()]).sort((a, b) => b.length - a.length)[0];
  const fixed = holdings.filter((h) => !withSym.includes(h)).reduce((t, h) => t + h.cost, 0);
  return base.map(([t]) => {
    let v = fixed;
    withSym.forEach((h) => {
      const pts = hist[h.symbol.toUpperCase()];
      let c = pts[0][1];
      for (let i = 0; i < pts.length && pts[i][0] <= t; i++) c = pts[i][1];
      v += c * h.qty;
    });
    return [t, Math.round(v * 100) / 100];
  });
}
