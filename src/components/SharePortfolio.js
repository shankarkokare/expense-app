import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from './ui';
import { colors } from '../theme';
import { money, fmtDateTime } from '../utils/format';
import { fetchPrices, cachedPrices } from '../utils/sharePrice';
import { holdingsOf } from '../utils/shares';

const r2 = (x) => Math.round(x * 100) / 100;
export default function SharePortfolio({ entries, shares }) {
  const holdings = holdingsOf(entries, shares).filter((h) => h.qty > 0);
  const symbols = holdings.map((h) => h.symbol).filter(Boolean);
  const [prices, setPrices] = useState({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const refresh = async () => {
    if (!symbols.length) return;
    setBusy(true);
    setMsg('');
    try {
      const { prices: p, failed } = await fetchPrices(symbols);
      setPrices(p);
      if (failed) setMsg(failed === symbols.length ? 'Could not get live prices (no internet or the price service is down). Showing the last known prices.' : `${failed} price(s) could not be updated.`);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    cachedPrices().then(setPrices);
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbols.join(',')]);

  if (!holdings.length) return null;
  let value = 0;
  let cost = 0;
  let priced = 0;
  holdings.forEach((h) => {
    const p = h.symbol && prices[h.symbol.toUpperCase()];
    if (p) {
      value += p.price * h.qty;
      cost += h.cost;
      priced += 1;
    }
  });
  const pl = r2(value - cost);
  const lastAt = Math.max(0, ...holdings.map((h) => (h.symbol && prices[h.symbol.toUpperCase()] ? prices[h.symbol.toUpperCase()].at : 0)));

  return (
    <Card style={{ padding: 0, overflow: 'hidden' }}>
      <View style={{ backgroundColor: '#311B92', padding: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Ionicons name="pulse" size={20} color="#B39DDB" style={{ marginRight: 8 }} />
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 16, flex: 1 }}>Holdings · live value</Text>
          <TouchableOpacity onPress={refresh} disabled={busy} hitSlop={10}>
            {busy ? <ActivityIndicator color="#fff" /> : <Ionicons name="refresh" size={22} color="#fff" />}
          </TouchableOpacity>
        </View>
        {priced ? (
          <>
            <Text style={{ color: '#fff', fontSize: 28, fontWeight: '800', marginTop: 8 }}>{money(r2(value))}</Text>
            <Text style={{ color: pl >= 0 ? '#69F0AE' : '#FF8A80', fontWeight: '700' }}>
              {pl >= 0 ? '▲' : '▼'} {money(Math.abs(pl))} {cost ? `(${Math.abs(r2((pl / cost) * 100))}%)` : ''} on {money(r2(cost))} invested
            </Text>
            <Text style={{ color: 'rgba(255,255,255,0.6)', fontSize: 11, marginTop: 4 }}>
              {priced < holdings.length ? `${holdings.length - priced} share(s) without a price · ` : ''}
              {lastAt ? `Prices from Yahoo Finance, ${fmtDateTime(lastAt)}` : ''}
            </Text>
          </>
        ) : (
          <Text style={{ color: 'rgba(255,255,255,0.8)', marginTop: 8 }}>
            {busy ? 'Getting live prices…' : symbols.length ? 'No live price yet.' : 'Add the NSE symbol to a share (Dropdown lists → Share names) to see its live price.'}
          </Text>
        )}
      </View>
      {msg ? <Text style={{ color: colors.warning, fontSize: 12, paddingHorizontal: 16, paddingTop: 10 }}>{msg}</Text> : null}
      {holdings.map((h, i) => {
        const p = h.symbol && prices[h.symbol.toUpperCase()];
        const v = p ? r2(p.price * h.qty) : null;
        const g = p ? r2(v - h.cost) : null;
        const day = p && p.prevClose ? r2(((p.price - p.prevClose) / p.prevClose) * 100) : null;
        return (
          <View key={h.id} style={{ flexDirection: 'row', alignItems: 'center', padding: 14, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', color: colors.text }}>{h.name}</Text>
              <Text style={{ color: colors.muted, fontSize: 12 }}>
                {h.qty} shares · avg {money(h.avg)}
                {h.symbol ? ` · ${h.symbol}` : ''}
              </Text>
              {p ? (
                <Text style={{ color: day == null ? colors.muted : day >= 0 ? colors.primary : colors.danger, fontSize: 12, fontWeight: '600' }}>
                  Now {money(p.price)}
                  {day != null ? `  ${day >= 0 ? '+' : ''}${day}% today` : ''}
                </Text>
              ) : null}
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ fontWeight: '800', color: colors.text }}>{v != null ? money(v) : money(h.cost)}</Text>
              {g != null ? (
                <Text style={{ color: g >= 0 ? colors.primary : colors.danger, fontSize: 12, fontWeight: '700' }}>
                  {g >= 0 ? '+' : '−'}
                  {money(Math.abs(g))}
                </Text>
              ) : (
                <Text style={{ color: colors.muted, fontSize: 12 }}>cost</Text>
              )}
            </View>
          </View>
        );
      })}
    </Card>
  );
}
