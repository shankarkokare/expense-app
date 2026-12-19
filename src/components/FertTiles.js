import React from 'react';
import { View, Text, TouchableOpacity, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import { blankLine, lineAmount } from '../utils/lineItems';
import { money } from '../utils/format';

// Fertilizers as tiles: tap to add, then + / − for the bags. Rate comes from the list (can be changed).
const FC = ['#1B7F5A', '#2D6CDF', '#E8710A', '#C0392B', '#7CB342', '#8E44AD', '#0288D1', '#D98A00'];
export default function FertTiles({ options, lines, onChange }) {
  const chosen = lines.filter((l) => l.itemId);
  const lineOf = (k) => chosen.find((l) => l.itemId === k);
  const put = (next) => onChange(next.length ? next : [blankLine()]);
  const toggle = (o) => {
    if (lineOf(o.key)) return;
    put([...chosen, { ...blankLine(), itemId: o.key, itemName: o.label, qty: '1', unit: o.unit || 'Bag', rate: o.defaultRate ? String(o.defaultRate) : '' }]);
  };
  const patch = (k, p) => put(chosen.map((l) => (l.itemId === k ? { ...l, ...p } : l)));
  const step = (k, d) => {
    const l = lineOf(k);
    const q = Math.max(0, (Number(l.qty) || 0) + d);
    if (!q) return put(chosen.filter((x) => x.itemId !== k));
    patch(k, { qty: String(q) });
  };
  const total = chosen.reduce((t, l) => t + lineAmount(l), 0);
  const bags = chosen.reduce((t, l) => t + (Number(l.qty) || 0), 0);
  if (!options.length) return <Text style={{ color: colors.muted, marginBottom: 12 }}>No fertilizers in the list yet. Add them in Dropdown lists → Fertilizers.</Text>;
  return (
    <View>
      <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 12 }}>Tap to add, then set how many.</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
        {options.map((o, i) => {
          const c = FC[i % FC.length];
          const l = lineOf(o.key);
          return (
            <TouchableOpacity
              key={o.key}
              onPress={() => toggle(o)}
              activeOpacity={l ? 1 : 0.85}
              style={{ width: '48.5%', borderRadius: 18, padding: 12, marginBottom: 10, backgroundColor: l ? c + '12' : '#fff', borderWidth: 2, borderColor: l ? c : 'transparent', shadowColor: '#0B3D2A', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: c, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="flask" size={16} color="#fff" />
                </View>
                <View style={{ flex: 1 }} />
                {l ? <Ionicons name="checkmark-circle" size={20} color={c} /> : null}
              </View>
              <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text, marginTop: 8 }} numberOfLines={2}>
                {o.label}
              </Text>
              {l ? (
                <>
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
                    <Text style={{ fontSize: 11, color: colors.muted }}>₹</Text>
                    <TextInput
                      value={l.rate}
                      onChangeText={(v) => patch(o.key, { rate: v.replace(/[^0-9.]/g, '') })}
                      keyboardType="decimal-pad"
                      placeholder="rate"
                      style={{ fontSize: 12, color: colors.text, paddingVertical: 2, paddingHorizontal: 4, minWidth: 50, borderBottomWidth: 1, borderBottomColor: c + '66' }}
                    />
                    <Text style={{ fontSize: 11, color: colors.muted }}> / {l.unit || 'unit'}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 12, padding: 3, marginTop: 8, alignSelf: 'flex-start' }}>
                    <TouchableOpacity onPress={() => step(o.key, -1)} hitSlop={6} style={{ width: 30, height: 30, borderRadius: 10, backgroundColor: c + '18', alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name="remove" size={16} color={c} />
                    </TouchableOpacity>
                    <TextInput
                      value={l.qty}
                      onChangeText={(v) => patch(o.key, { qty: v.replace(/[^0-9.]/g, '') })}
                      keyboardType="decimal-pad"
                      style={{ width: 40, textAlign: 'center', fontSize: 16, fontWeight: '800', color: colors.text, paddingVertical: 0 }}
                    />
                    <TouchableOpacity onPress={() => step(o.key, 1)} hitSlop={6} style={{ width: 30, height: 30, borderRadius: 10, backgroundColor: c, alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name="add" size={16} color="#fff" />
                    </TouchableOpacity>
                  </View>
                </>
              ) : (
                <>
                  <Text style={{ fontSize: 11, color: colors.muted }}>{o.defaultRate ? `₹${o.defaultRate} / ${o.unit || 'unit'}` : 'rate on bill'}</Text>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: c, marginTop: 6 }}>+ Add</Text>
                </>
              )}
            </TouchableOpacity>
          );
        })}
      </View>
      {chosen.length ? (
        <Text style={{ color: colors.muted, fontSize: 12, marginBottom: 4 }}>
          {bags} {bags === 1 ? 'unit' : 'units'} · {chosen.length} fertilizer{chosen.length === 1 ? '' : 's'}
          {total ? ` · ${money(total)}` : ''}
        </Text>
      ) : null}
    </View>
  );
}
