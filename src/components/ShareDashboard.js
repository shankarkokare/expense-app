// Share market landing (design A2, dark): one holder switch at the top drives everything below,
// live value with a price-history chart, Invested / Profit / Today, holdings with small charts, activity.
import React, { useEffect, useMemo, useState } from 'react';
import { View, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Text } from '../i18n/Text';
import Svg, { Defs, LinearGradient, Stop, Path, Polyline, Circle } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { money, fmtDate, fmtDateTime } from '../utils/format';
import { fetchPrices, cachedPrices, fetchHistory, valueSeries, PERIODS } from '../utils/sharePrice';
import { holdingsOf } from '../utils/shares';

export const DARK = { bg: '#0F0D1E', card: '#1B1830', line: '#2A2645', text: '#FFFFFF', sub: '#A9A3C9', muted: '#8E88B0', up: '#34E89E', down: '#FF5C7A', purple: '#7C3AED', pink: '#C026D3' };
const D = DARK;
const r2 = (x) => Math.round(x * 100) / 100;
const TINTS = ['#5C9CFF', '#34C08F', '#FF7A9A', '#FFA552', '#B388FF', '#4DD0E1', '#FFD54F'];
const sgn = (v) => `${v >= 0 ? '+' : '−'}${money(Math.abs(v))}`;
const pctTxt = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}%`;

function AreaChart({ pts, width, height, color }) {
  if (!width || pts.length < 2) return <View style={{ height }} />;
  const vs = pts.map((p) => p[1]);
  const min = Math.min(...vs);
  const max = Math.max(...vs);
  const span = max - min || 1;
  const xy = pts.map((p, i) => [(i / (pts.length - 1)) * width, 6 + (1 - (p[1] - min) / span) * (height - 12)]);
  const line = xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const last = xy[xy.length - 1];
  return (
    <Svg width={width} height={height}>
      <Defs>
        <LinearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={color} stopOpacity="0.45" />
          <Stop offset="1" stopColor={color} stopOpacity="0" />
        </LinearGradient>
      </Defs>
      <Path d={`M0,${height} L${line.split(' ').join(' L')} L${width},${height} Z`} fill="url(#fill)" />
      <Polyline points={line} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      <Circle cx={last[0] - 2} cy={last[1]} r={4.5} fill="#fff" stroke={color} strokeWidth={2.5} />
    </Svg>
  );
}
function Spark({ pts, up }) {
  if (!pts || pts.length < 2) return <View style={{ width: 54 }} />;
  const w = 54;
  const h = 22;
  const vs = pts.map((p) => p[1]);
  const min = Math.min(...vs);
  const span = Math.max(...vs) - min || 1;
  const line = pts.map((p, i) => `${((i / (pts.length - 1)) * w).toFixed(1)},${(2 + (1 - (p[1] - min) / span) * (h - 4)).toFixed(1)}`).join(' ');
  return (
    <Svg width={w} height={h}>
      <Polyline points={line} fill="none" stroke={up ? D.up : D.down} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
    </Svg>
  );
}

export default function ShareDashboard({ entries, shares, holders, holder, setHolder, onEdit, onDelete, canDelete, children, footer }) {
  const scoped = entries.filter((e) => holder === 'all' || (e.holderId || '__none') === holder);
  const holdings = holdingsOf(scoped, shares).filter((h) => h.qty > 0);
  const allSymbols = [...new Set(holdingsOf(entries, shares).filter((h) => h.qty > 0).map((h) => h.symbol).filter(Boolean).map((s) => s.toUpperCase()))];
  const [prices, setPrices] = useState({});
  const [busy, setBusy] = useState(false);
  const [period, setPeriod] = useState('6M');
  const [hist, setHist] = useState({});
  const [spark, setSpark] = useState({});
  const [w, setW] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [msg, setMsg] = useState('');

  const refresh = async () => {
    if (!allSymbols.length) return;
    setBusy(true);
    try {
      const { prices: p, failed } = await fetchPrices(allSymbols);
      setPrices(p);
      setMsg(failed ? (failed === allSymbols.length ? 'Could not get live prices. Showing the last known prices.' : `${failed} price(s) could not be updated.`) : '');
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    cachedPrices().then(setPrices);
    refresh();
    Promise.all(allSymbols.map(async (s) => [s, await fetchHistory(s, '1M')])).then((r) => setSpark(Object.fromEntries(r)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allSymbols.join(',')]);
  useEffect(() => {
    let live = true;
    Promise.all(allSymbols.map(async (s) => [s, await fetchHistory(s, period)])).then((r) => live && setHist(Object.fromEntries(r)));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allSymbols.join(','), period]);

  let value = 0;
  let cost = 0;
  let day = 0;
  holdings.forEach((h) => {
    const p = h.symbol && prices[h.symbol.toUpperCase()];
    cost += h.cost;
    value += p ? p.price * h.qty : h.cost;
    if (p && p.prevClose) day += (p.price - p.prevClose) * h.qty;
  });
  const pl = r2(value - cost);
  const plPct = cost ? (pl / cost) * 100 : 0;
  const series = useMemo(() => {
    const s = valueSeries(holdings, hist);
    if (s.length) s[s.length - 1] = [s[s.length - 1][0], value];
    return s;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hist, holder, value]);
  const pChange = series.length > 1 ? series[series.length - 1][1] - series[0][1] : null;
  const lastAt = Math.max(0, ...allSymbols.map((s) => (prices[s] ? prices[s].at : 0)));
  const opts = [{ key: 'all', label: 'Family' }, ...holders.map((h) => ({ key: h.id, label: h.name.split(' ')[0] })), ...(entries.some((e) => !e.holderId) ? [{ key: '__none', label: 'Others' }] : [])];
  const acts = [...scoped].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.at || 0) - (a.at || 0));
  const shown = showAll ? acts : acts.slice(0, 5);

  return (
    <View>
      <StatusBar style="light" />
      {/* the only holder picker */}
      <View style={{ flexDirection: 'row', backgroundColor: D.card, borderRadius: 15, padding: 4, borderWidth: 1, borderColor: D.line }}>
        {opts.map((o) => {
          const on = holder === o.key;
          return (
            <TouchableOpacity key={o.key} onPress={() => setHolder(o.key)} style={{ flex: 1, paddingVertical: 9, borderRadius: 12, alignItems: 'center', backgroundColor: on ? D.purple : 'transparent', ...(on ? { shadowColor: D.purple, shadowOpacity: 0.5, shadowRadius: 10, elevation: 4 } : {}) }}>
              <Text style={{ color: on ? '#fff' : D.sub, fontWeight: '800', fontSize: 13 }} numberOfLines={1}>{o.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 18 }}>
        <Text style={{ color: D.sub, fontSize: 12, flex: 1 }}>Current value</Text>
        <TouchableOpacity onPress={refresh} disabled={busy} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center' }}>
          {busy ? <ActivityIndicator size="small" color={D.up} /> : <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: D.up, marginRight: 5 }} />}
          <Text style={{ color: D.up, fontSize: 11, fontWeight: '800', marginLeft: busy ? 5 : 0 }}>{busy ? 'UPDATING' : 'LIVE'}</Text>
        </TouchableOpacity>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' }}>
        <Text style={{ color: D.text, fontSize: 34, fontWeight: '800', marginRight: 10 }}>{money(value)}</Text>
        {cost ? (
          <View style={{ backgroundColor: (pl >= 0 ? D.up : D.down) + '22', borderRadius: 9, paddingHorizontal: 8, paddingVertical: 3 }}>
            <Text style={{ color: pl >= 0 ? D.up : D.down, fontWeight: '800', fontSize: 13 }}>{pl >= 0 ? '▲' : '▼'} {pctTxt(plPct)}</Text>
          </View>
        ) : null}
      </View>

      <View style={{ marginHorizontal: -16, marginTop: 6 }} onLayout={(ev) => setW(ev.nativeEvent.layout.width)}>
        {series.length > 1 ? (
          <AreaChart pts={series} width={w} height={110} color="#A855F7" />
        ) : (
          <View style={{ height: 110, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: D.muted, fontSize: 12 }}>{holdings.some((h) => h.symbol) ? 'Loading price history…' : 'Add NSE symbols to your shares to see the chart'}</Text>
          </View>
        )}
      </View>
      {pChange != null ? (
        <Text style={{ color: pChange >= 0 ? D.up : D.down, fontSize: 12, fontWeight: '700', textAlign: 'center', marginTop: 2 }}>
          {sgn(pChange)} {(PERIODS.find((p) => p.key === period) || {}).label} · value of today's shares
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', marginTop: 8 }}>
        {PERIODS.map((p) => (
          <TouchableOpacity key={p.key} onPress={() => setPeriod(p.key)} style={{ flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: 10, backgroundColor: period === p.key ? '#fff' : 'transparent' }}>
            <Text style={{ color: period === p.key ? D.purple : D.sub, fontWeight: '800', fontSize: 12 }}>{p.key}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
        {[
          ['Invested', money(cost), D.text],
          [pl >= 0 ? 'Profit' : 'Loss', sgn(pl), pl >= 0 ? D.up : D.down],
          ['Today', day ? sgn(day) : '—', day >= 0 ? D.up : D.down],
        ].map(([l, v, c]) => (
          <View key={l} style={{ flex: 1, backgroundColor: D.card, borderRadius: 14, borderWidth: 1, borderColor: D.line, padding: 10 }}>
            <Text style={{ color: D.muted, fontSize: 11 }}>{l}</Text>
            <Text style={{ color: c, fontWeight: '800', fontSize: 14 }} numberOfLines={1}>{v}</Text>
          </View>
        ))}
      </View>
      {lastAt ? <Text style={{ color: D.muted, fontSize: 10, marginTop: 6 }}>Prices from Yahoo Finance · {fmtDateTime(lastAt)}</Text> : null}
      {msg ? <Text style={{ color: '#FFB74D', fontSize: 12, marginTop: 4 }}>{msg}</Text> : null}

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 18, marginBottom: 8 }}>
        <Text style={{ color: D.text, fontWeight: '800', fontSize: 16 }}>Holdings</Text>
        <Text style={{ color: D.muted, fontSize: 12 }}>{holdings.length} share{holdings.length === 1 ? '' : 's'}</Text>
      </View>
      {holdings.length === 0 ? <Text style={{ color: D.muted, marginBottom: 8 }}>No shares held yet.</Text> : null}
      {holdings
        .map((h) => {
          const p = h.symbol && prices[h.symbol.toUpperCase()];
          return { h, p, v: p ? p.price * h.qty : h.cost };
        })
        .sort((a, b) => b.v - a.v)
        .map(({ h, p, v }, i) => {
          const tint = TINTS[i % TINTS.length];
          const g = p && h.avg ? ((p.price - h.avg) / h.avg) * 100 : null;
          return (
            <View key={h.id} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: D.card, borderRadius: 18, borderWidth: 1, borderColor: D.line, padding: 12, marginBottom: 8 }}>
              <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: tint + '30', borderWidth: 1, borderColor: tint + '70', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
                <Text style={{ color: tint, fontWeight: '800', fontSize: 12 }}>{(h.symbol || h.name || '?').slice(0, 2).toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1, marginRight: 6 }}>
                <Text style={{ color: D.text, fontWeight: '800', fontSize: 14 }} numberOfLines={1}>{h.symbol || h.name}</Text>
                <Text style={{ color: D.muted, fontSize: 11 }} numberOfLines={1}>{h.qty} × {money(h.avg)}{p ? ` · now ${money(p.price)}` : ''}</Text>
              </View>
              <Spark pts={h.symbol ? spark[h.symbol.toUpperCase()] : null} up={g == null || g >= 0} />
              <View style={{ alignItems: 'flex-end', minWidth: 82, marginLeft: 6 }}>
                <Text style={{ color: D.text, fontWeight: '800', fontSize: 14 }}>{money(v)}</Text>
                <Text style={{ color: g == null ? D.muted : g >= 0 ? D.up : D.down, fontWeight: '800', fontSize: 11 }}>{g == null ? 'no live price' : pctTxt(g)}</Text>
              </View>
            </View>
          );
        })}

      {children}

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 10, marginBottom: 8 }}>
        <Text style={{ color: D.text, fontWeight: '800', fontSize: 16 }}>Activity</Text>
        <Text style={{ color: D.muted, fontSize: 12 }}>{acts.length} entr{acts.length === 1 ? 'y' : 'ies'}</Text>
      </View>
      {acts.length === 0 ? <Text style={{ color: D.muted }}>No entries yet.</Text> : null}
      {shown.length ? (
        <View style={{ backgroundColor: D.card, borderRadius: 18, borderWidth: 1, borderColor: D.line, paddingHorizontal: 12 }}>
          {shown.map((e, i) => {
            const buy = e.direction === 'out';
            const val = e.direction === 'value';
            const c = val ? '#B388FF' : buy ? D.up : D.down;
            const what = val ? 'Current value noted' : `${buy ? (e.shareName ? 'Bought' : 'Invested') : e.shareName ? 'Sold' : 'Withdrawn'}${e.shareName ? ` ${e.shareName}${e.qty ? ` × ${e.qty}` : ''}` : ''}`;
            return (
              <TouchableOpacity key={e.id} onPress={() => onEdit(e)} onLongPress={() => canDelete(e) && onDelete(e)} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderTopWidth: i ? 1 : 0, borderTopColor: D.line }}>
                <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: c + '22', alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
                  <Ionicons name={val ? 'pulse' : buy ? 'arrow-down' : 'arrow-up'} size={15} color={c} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: D.text, fontWeight: '700', fontSize: 13 }} numberOfLines={1}>{what}</Text>
                  <Text style={{ color: D.muted, fontSize: 11 }} numberOfLines={1}>{[fmtDate(e.date), e.price ? `@ ${money(e.price)}` : '', e.party, e.note].filter(Boolean).join(' · ')}</Text>
                </View>
                <Text style={{ color: D.text, fontWeight: '800', fontSize: 13 }}>{money(e.amount)}</Text>
                {canDelete(e) ? (
                  <TouchableOpacity onPress={() => onDelete(e)} hitSlop={10} style={{ marginLeft: 10 }}>
                    <Ionicons name="trash-outline" size={16} color={D.down} />
                  </TouchableOpacity>
                ) : null}
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}
      {acts.length > 5 ? (
        <TouchableOpacity onPress={() => setShowAll(!showAll)} style={{ alignItems: 'center', paddingVertical: 10 }}>
          <Text style={{ color: '#B388FF', fontWeight: '800' }}>{showAll ? 'Show less' : `Show all ${acts.length}`}</Text>
        </TouchableOpacity>
      ) : null}
      {footer}
    </View>
  );
}
