import React from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Text, TextInput } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import { blankLine, lineAmount } from '../utils/lineItems';
import { money } from '../utils/format';

// Farm items as tiles: tap to add, then + / − for the quantity. Rate comes from the list (can be changed).
// Used for fertilizers, tilling work and other farm items. PumpTiles (insecticide) and LabourCards below.
const FC = ['#1B7F5A', '#2D6CDF', '#E8710A', '#C0392B', '#7CB342', '#8E44AD', '#0288D1', '#D98A00'];
export default function FertTiles({ options, lines, onChange, icon = 'flask', defaultUnit = 'Bag', word = 'fertilizer', listName = 'Fertilizers' }) {
  const chosen = lines.filter((l) => l.itemId);
  const lineOf = (k) => chosen.find((l) => l.itemId === k);
  const put = (next) => onChange(next.length ? next : [blankLine()]);
  const toggle = (o) => {
    if (lineOf(o.key)) return;
    put([...chosen, { ...blankLine(), itemId: o.key, itemName: o.label, qty: '1', unit: o.unit || defaultUnit, rate: o.defaultRate ? String(o.defaultRate) : '' }]);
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
  if (!options.length) return <Text style={{ color: colors.muted, marginBottom: 12 }}>Nothing in the {listName} list yet. Use detailed entry below, or add them in Dropdown lists.</Text>;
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
                  <Ionicons name={icon} size={16} color="#fff" />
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
          {chosen.length} {word}
          {chosen.length === 1 ? '' : 's'} · quantity {bags}
          {total ? ` · ${money(total)}` : ''}
        </Text>
      ) : null}
    </View>
  );
}

// Insecticide: tap to add, then pumps (+ / −) and ml per pump
export function PumpTiles({ options, lines, onChange }) {
  const chosen = lines.filter((l) => l.itemId);
  const lineOf = (k) => chosen.find((l) => l.itemId === k);
  const put = (next) => onChange(next.length ? next : [blankLine()]);
  const patch = (k, p) => put(chosen.map((l) => (l.itemId === k ? { ...l, ...p } : l)));
  const add = (o) => !lineOf(o.key) && put([...chosen, { ...blankLine(), itemId: o.key, itemName: o.label, pumps: '1', mlPerPump: '', unit: 'ml' }]);
  const step = (k, d) => {
    const q = Math.max(0, (Number(lineOf(k).pumps) || 0) + d);
    if (!q) return put(chosen.filter((x) => x.itemId !== k));
    patch(k, { pumps: String(q) });
  };
  if (!options.length) return <Text style={{ color: colors.muted, marginBottom: 12 }}>Nothing in the Insecticides list yet. Use detailed entry below, or add them in Dropdown lists.</Text>;
  return (
    <View>
      <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 12 }}>Tap to add, then set pumps and ml per pump.</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
        {options.map((o, i) => {
          const c = FC[(i + 3) % FC.length];
          const l = lineOf(o.key);
          const ml = l && Number(l.pumps) > 0 && Number(l.mlPerPump) > 0 ? Math.round(Number(l.pumps) * Number(l.mlPerPump) * 100) / 100 : 0;
          return (
            <TouchableOpacity key={o.key} onPress={() => add(o)} activeOpacity={l ? 1 : 0.85} style={[tile, { backgroundColor: l ? c + '12' : '#fff', borderColor: l ? c : 'transparent' }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={[dot, { backgroundColor: c }]}>
                  <Ionicons name="bug" size={16} color="#fff" />
                </View>
                <View style={{ flex: 1 }} />
                {l ? <Ionicons name="checkmark-circle" size={20} color={c} /> : null}
              </View>
              <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text, marginTop: 8 }} numberOfLines={2}>
                {o.label}
              </Text>
              {l ? (
                <>
                  <Text style={{ fontSize: 11, color: colors.muted, marginTop: 4 }}>Pumps</Text>
                  <Stepper c={c} value={l.pumps} onText={(v) => patch(o.key, { pumps: v })} onStep={(d) => step(o.key, d)} />
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
                    <TextInput value={l.mlPerPump} onChangeText={(v) => patch(o.key, { mlPerPump: v.replace(/[^0-9.]/g, '') })} keyboardType="decimal-pad" placeholder="ml" style={small(c)} />
                    <Text style={{ fontSize: 11, color: colors.muted }}> ml per pump</Text>
                  </View>
                  {ml ? <Text style={{ fontSize: 12, fontWeight: '700', color: c, marginTop: 4 }}>= {ml} ml</Text> : null}
                </>
              ) : (
                <Text style={{ fontSize: 12, fontWeight: '700', color: c, marginTop: 6 }}>+ Add</Text>
              )}
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

// Labour: pick the work as tiles, then one card per labourer (name · ₹ per day · days + / −)
export function LabourCards({ works, lines, onChange }) {
  const filled = lines.length ? lines : [blankLine()];
  const patch = (i, p) => onChange(filled.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const last = filled[filled.length - 1] || {};
  const addOne = () => onChange([...filled, { ...blankLine(), workId: last.workId, workName: last.workName, rate: last.rate, unit: 'days', qty: last.qty || '1' }]);
  const drop = (i) => onChange(filled.length > 1 ? filled.filter((_, j) => j !== i) : [blankLine()]);
  const total = filled.reduce((t, l) => t + lineAmount(l), 0);
  const days = (l, d) => patch(filled.indexOf(l), { qty: String(Math.max(1, (Number(l.qty) || 0) + d)), unit: 'days' });
  return (
    <View>
      {filled.map((l, i) => {
        const c = FC[i % FC.length];
        return (
          <View key={l.key} style={{ backgroundColor: '#fff', borderRadius: 20, padding: 14, marginBottom: 12, shadowColor: '#0B3D2A', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={[dot, { backgroundColor: c, width: 36, height: 36, borderRadius: 18 }]}>
                <Text style={{ color: '#fff', fontWeight: '800' }}>{(l.itemName || String(i + 1))[0].toUpperCase()}</Text>
              </View>
              <TextInput value={l.itemName} onChangeText={(v) => patch(i, { itemName: v, unit: 'days' })} placeholder="Labour name" style={{ flex: 1, fontSize: 16, fontWeight: '700', color: colors.text, marginLeft: 10, paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: '#E3E8E5' }} />
              {filled.length > 1 ? (
                <TouchableOpacity onPress={() => drop(i)} hitSlop={8} style={{ marginLeft: 8 }}>
                  <Ionicons name="close-circle" size={22} color="#C5CCC8" />
                </TouchableOpacity>
              ) : null}
            </View>
            {works.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 10 }}>
                {works.map((w) => {
                  const on = l.workId === w.key;
                  return (
                    <TouchableOpacity key={w.key} onPress={() => patch(i, { workId: w.key, workName: w.label, workOther: false })} style={{ paddingHorizontal: 11, paddingVertical: 7, borderRadius: 12, marginRight: 6, marginBottom: 6, backgroundColor: on ? c : '#F0F2F1' }}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: on ? '#fff' : colors.text }}>{w.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : (
              <TextInput value={l.workName} onChangeText={(v) => patch(i, { workName: v, workId: null })} placeholder="Work done (e.g. Weeding)" style={{ fontSize: 14, color: colors.text, marginTop: 10, paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: '#E3E8E5' }} />
            )}
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
              <Text style={{ fontSize: 13, color: colors.muted }}>₹</Text>
              <TextInput value={l.rate} onChangeText={(v) => patch(i, { rate: v.replace(/[^0-9.]/g, ''), unit: 'days' })} keyboardType="decimal-pad" placeholder="per day" style={[small(c), { minWidth: 70, fontSize: 14 }]} />
              <Text style={{ fontSize: 12, color: colors.muted, marginRight: 'auto' }}> / day</Text>
              <Stepper c={c} value={l.qty} onText={(v) => patch(i, { qty: v, unit: 'days' })} onStep={(d) => days(l, d)} />
              <Text style={{ fontSize: 12, color: colors.muted, marginLeft: 4 }}>days</Text>
            </View>
            {lineAmount(l) ? <Text style={{ fontSize: 13, fontWeight: '800', color: c, marginTop: 6, textAlign: 'right' }}>{money(lineAmount(l))}</Text> : null}
          </View>
        );
      })}
      <TouchableOpacity onPress={addOne} activeOpacity={0.85} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.primary, borderRadius: 16, paddingVertical: 12, marginBottom: 10 }}>
        <Ionicons name="person-add-outline" size={17} color={colors.primary} />
        <Text style={{ color: colors.primary, fontWeight: '800', marginLeft: 6 }}>Add another labourer</Text>
      </TouchableOpacity>
      {total ? <Text style={{ color: colors.muted, fontSize: 12, marginBottom: 4 }}>{filled.length} labourer{filled.length === 1 ? '' : 's'} · {money(total)}</Text> : null}
    </View>
  );
}

const tile = { width: '48.5%', borderRadius: 18, padding: 12, marginBottom: 10, borderWidth: 2, shadowColor: '#0B3D2A', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 };
const dot = { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' };
const small = (c) => ({ fontSize: 12, color: colors.text, paddingVertical: 2, paddingHorizontal: 4, minWidth: 50, borderBottomWidth: 1, borderBottomColor: c + '66' });
function Stepper({ c, value, onText, onStep }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 12, padding: 3, marginTop: 4, alignSelf: 'flex-start', borderWidth: 1, borderColor: '#EEF1EF' }}>
      <TouchableOpacity onPress={() => onStep(-1)} hitSlop={6} style={{ width: 30, height: 30, borderRadius: 10, backgroundColor: c + '18', alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="remove" size={16} color={c} />
      </TouchableOpacity>
      <TextInput value={value} onChangeText={(v) => onText(v.replace(/[^0-9.]/g, ''))} keyboardType="decimal-pad" style={{ width: 40, textAlign: 'center', fontSize: 16, fontWeight: '800', color: colors.text, paddingVertical: 0 }} />
      <TouchableOpacity onPress={() => onStep(1)} hitSlop={6} style={{ width: 30, height: 30, borderRadius: 10, backgroundColor: c, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="add" size={16} color="#fff" />
      </TouchableOpacity>
    </View>
  );
}
