import React, { useEffect, useState } from 'react';
import { View, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Text } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import { money, fmtDateTime } from '../utils/format';
import { fetchPrices, cachedPrices } from '../utils/sharePrice';
import { holdingsOf } from '../utils/shares';

const r2 = (x) => Math.round(x * 100) / 100;
const HOLDER_COLORS = [
  ['#0E8C6A', '#34C08F'],
  ['#D81B60', '#FF7A9A'],
  ['#2D6CDF', '#5C9CFF'],
  ['#E8710A', '#FFA552'],
  ['#5E35B1', '#8E6CF0'],
];
const initials = (n) =>
  (n || '?')
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

// value / profit of a set of holdings at the live prices we have
function valueOf(holdings, prices) {
  let value = 0;
  let cost = 0;
  let day = 0;
  holdings.forEach((h) => {
    const p = h.symbol && prices[h.symbol.toUpperCase()];
    cost += h.cost;
    value += p ? p.price * h.qty : h.cost;
    if (p && p.prevClose) day += (p.price - p.prevClose) * h.qty;
  });
  return { value: r2(value), cost: r2(cost), pl: r2(value - cost), day: r2(day) };
}

// Share market: family total, then one bright card per account holder (tap to see their shares)
export default function SharePortfolio({ entries, shares }) {
  const all = holdingsOf(entries, shares).filter((h) => h.qty > 0);
  const symbols = all.map((h) => h.symbol).filter(Boolean);
  const [prices, setPrices] = useState({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [open, setOpen] = useState(null);

  const refresh = async () => {
    if (!symbols.length) return;
    setBusy(true);
    setMsg('');
    try {
      const { prices: p, failed } = await fetchPrices(symbols);
      setPrices(p);
      if (failed) setMsg(failed === symbols.length ? 'Could not get live prices. Showing the last known prices.' : `${failed} price(s) could not be updated.`);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    cachedPrices().then(setPrices);
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbols.join(',')]);

  if (!all.length) return null;
  const total = valueOf(all, prices);
  const lastAt = Math.max(0, ...all.map((h) => (h.symbol && prices[h.symbol.toUpperCase()] ? prices[h.symbol.toUpperCase()].at : 0)));

  // group by account holder
  const holders = {};
  entries.forEach((e) => {
    const k = e.holderId || '__none';
    if (!holders[k]) holders[k] = { id: k, name: e.holderName || 'No account holder', entries: [] };
    holders[k].entries.push(e);
  });
  const groups = Object.values(holders)
    .map((g) => ({ ...g, holdings: holdingsOf(g.entries, shares).filter((h) => h.qty > 0) }))
    .filter((g) => g.holdings.length)
    .map((g) => ({ ...g, v: valueOf(g.holdings, prices) }))
    .sort((a, b) => b.v.value - a.v.value);

  const Pill = ({ text, color, bg }) => (
    <View style={{ backgroundColor: bg, borderRadius: 12, paddingHorizontal: 11, paddingVertical: 5, marginHorizontal: 4 }}>
      <Text style={{ color, fontWeight: '800', fontSize: 13 }}>{text}</Text>
    </View>
  );

  return (
    <View style={{ marginBottom: 8 }}>
      {/* family total */}
      <View style={{ alignItems: 'center', marginBottom: 22 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ color: colors.muted }}>Family portfolio · </Text>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: busy ? colors.warning : colors.primary, marginRight: 4 }} />
          <Text style={{ color: colors.primary, fontWeight: '700' }}>{busy ? 'Updating' : 'Live'}</Text>
          <TouchableOpacity onPress={refresh} disabled={busy} hitSlop={10} style={{ marginLeft: 8 }}>
            {busy ? <ActivityIndicator size="small" color={colors.primary} /> : <Ionicons name="refresh" size={16} color={colors.muted} />}
          </TouchableOpacity>
        </View>
        <Text style={{ fontSize: 36, fontWeight: '800', color: colors.text, marginTop: 2 }}>{money(total.value)}</Text>
        <View style={{ flexDirection: 'row', marginTop: 4 }}>
          <Pill
            text={`${total.pl >= 0 ? '▲ +' : '▼ −'}${money(Math.abs(total.pl))}${total.cost ? ` · ${Math.abs(r2((total.pl / total.cost) * 100))}%` : ''}`}
            color={total.pl >= 0 ? colors.primary : colors.danger}
            bg={total.pl >= 0 ? '#E9F7EF' : '#FDECEA'}
          />
          {total.day ? <Pill text={`Today ${total.day >= 0 ? '+' : '−'}${money(Math.abs(total.day))}`} color="#5E35B1" bg="#F2EEFC" /> : null}
        </View>
        {lastAt ? <Text style={{ color: colors.muted, fontSize: 11, marginTop: 6 }}>Prices from Yahoo Finance · {fmtDateTime(lastAt)}</Text> : null}
        {msg ? <Text style={{ color: colors.warning, fontSize: 12, marginTop: 4, textAlign: 'center' }}>{msg}</Text> : null}
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 12 }}>
        <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>Account holders</Text>
        <Text style={{ fontSize: 12, color: colors.muted }}>Tap to see shares</Text>
      </View>

      {groups.map((g, i) => {
        const [c1] = HOLDER_COLORS[i % HOLDER_COLORS.length];
        const isOpen = open === g.id;
        return (
          <View key={g.id} style={{ marginBottom: 16 }}>
            <TouchableOpacity
              activeOpacity={0.9}
              onPress={() => setOpen(isOpen ? null : g.id)}
              style={{ backgroundColor: c1, borderRadius: 26, padding: 20, overflow: 'hidden', shadowColor: c1, shadowOpacity: 0.3, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 6 }}
            >
              <View style={{ position: 'absolute', right: -30, top: -40, width: 130, height: 130, borderRadius: 65, backgroundColor: 'rgba(255,255,255,0.1)' }} />
              <View style={{ position: 'absolute', right: 40, bottom: -50, width: 90, height: 90, borderRadius: 45, backgroundColor: 'rgba(255,255,255,0.07)' }} />
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.2)', borderWidth: 2, borderColor: 'rgba(255,255,255,0.5)', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
                  <Text style={{ color: '#fff', fontWeight: '800' }}>{initials(g.name)}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: '#fff', fontWeight: '800', fontSize: 17 }}>{g.name}</Text>
                  <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 12 }}>
                    {g.holdings.length} share{g.holdings.length === 1 ? '' : 's'}
                  </Text>
                </View>
                <Ionicons name={isOpen ? 'chevron-up' : 'chevron-down'} size={20} color="rgba(255,255,255,0.85)" />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 18 }}>
                <Text style={{ color: '#fff', fontSize: 26, fontWeight: '800' }}>{money(g.v.value)}</Text>
                <View style={{ backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 10, paddingHorizontal: 9, paddingVertical: 4, marginBottom: 4 }}>
                  <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>
                    {g.v.pl >= 0 ? '▲ +' : '▼ −'}
                    {money(Math.abs(g.v.pl))}
                  </Text>
                </View>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 14 }}>
                {g.holdings.map((h) => {
                  const p = h.symbol && prices[h.symbol.toUpperCase()];
                  const pct = p && h.avg ? r2(((p.price - h.avg) / h.avg) * 100) : null;
                  return (
                    <View key={h.id} style={{ flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 12, paddingHorizontal: 9, paddingVertical: 5, marginRight: 6, marginBottom: 6 }}>
                      <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>{h.symbol || h.name}</Text>
                      {pct != null ? (
                        <Text style={{ color: pct >= 0 ? '#C8F7DC' : '#FFD6D6', fontWeight: '800', fontSize: 12, marginLeft: 5 }}>
                          {pct >= 0 ? '▲' : '▼'} {Math.abs(Math.round(pct))}%
                        </Text>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            </TouchableOpacity>

            {isOpen
              ? g.holdings.map((h) => {
                  const p = h.symbol && prices[h.symbol.toUpperCase()];
                  const v = p ? r2(p.price * h.qty) : h.cost;
                  const gain = p ? r2(v - h.cost) : null;
                  return (
                    <View key={h.id} style={{ backgroundColor: '#fff', borderRadius: 18, padding: 14, marginTop: 10, borderLeftWidth: 3, borderLeftColor: c1, flexDirection: 'row', alignItems: 'center' }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontWeight: '800', color: colors.text }}>{h.name}</Text>
                        <Text style={{ color: colors.muted, fontSize: 11 }}>
                          {h.qty} × avg {money(h.avg)}
                          {p ? ` · now ${money(p.price)}` : ''}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={{ fontWeight: '800', color: colors.text }}>{money(v)}</Text>
                        {gain != null ? (
                          <Text style={{ color: gain >= 0 ? colors.primary : colors.danger, fontSize: 12, fontWeight: '700' }}>
                            {gain >= 0 ? '+' : '−'}
                            {money(Math.abs(gain))}
                          </Text>
                        ) : (
                          <Text style={{ color: colors.muted, fontSize: 11 }}>no live price</Text>
                        )}
                      </View>
                    </View>
                  );
                })
              : null}
          </View>
        );
      })}
    </View>
  );
}
