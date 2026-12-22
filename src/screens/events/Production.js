import React, { useState } from 'react';
import { View, TouchableOpacity, Alert } from 'react-native';
import { Text, TextInput } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { addPlanItem, updatePlanItem, deletePlanItem, newId } from '../../services/plan';
import { Input, Button, Empty } from '../../components/ui';
import Sheet from '../../components/Sheet';
import { colors } from '../../theme';
import { fmtDate } from '../../utils/format';
import { runPlan, fmtMin, fmtQty, isoOf } from '../../utils/production';
import { shadow } from './planShared';

export const ORANGE = '#E8710A';
const BLUE = '#2D6CDF';
const PCOL = ['#B8860B', ORANGE, '#1B7F5A', '#D81B60', '#0E7C9C', '#7B4DD6'];
const UNITS = ['kg', 'litre', 'pieces', 'tonne', 'bag', 'box'];

// Production inside Event management: products (raw materials + yield %), machines (capacity, cycle time per product), plans
export default function Production({ eventId, plan, profile, navigation }) {
  const [seg, setSeg] = useState('Products');
  const [sheet, setSheet] = useState(null); // { kind: 'product' | 'machine', d }
  const [busy, setBusy] = useState(false);
  const products = plan.filter((p) => p.kind === 'product');
  const machines = plan.filter((p) => p.kind === 'machine');
  const plans = plan.filter((p) => p.kind === 'prodplan');
  const d = sheet ? sheet.d : {};
  const upd = (p) => setSheet((x) => ({ ...x, d: { ...x.d, ...p } }));
  const save = async (fn) => {
    setBusy(true);
    try {
      await fn();
      setSheet(null);
    } catch (e) {
      Alert.alert('Could not save', e.message);
    } finally {
      setBusy(false);
    }
  };
  const del = (x, what) =>
    Alert.alert(`Delete ${x.name}?`, what, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => save(() => deletePlanItem(eventId, x.id)) },
    ]);
  const pName = (id) => (products.find((p) => p.id === id) || {}).name || '?';
  const segColor = { Products: ORANGE, Machines: BLUE, Plans: ORANGE }[seg];

  const productsView = () => (
    <>
      {products.length ? null : <Empty icon="cube-outline" text="Add the products you make, with their raw materials and yield %." />}
      {products.map((p, i) => (
        <TouchableOpacity key={p.id} onPress={() => setSheet({ kind: 'product', d: { ...p, raws: (p.raws || []).map((r) => ({ ...r, yield: String(r.yield || '') })) } })} activeOpacity={0.85} style={[{ backgroundColor: '#fff', borderRadius: 20, padding: 14, marginBottom: 10 }, shadow]}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ width: 44, height: 44, borderRadius: 15, backgroundColor: PCOL[i % PCOL.length], alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
              <Ionicons name="cube" size={21} color="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>{p.name}</Text>
              <Text style={{ fontSize: 11, color: colors.muted }} numberOfLines={1}>
                per {p.unit}
                {machines.filter((m) => (m.makes || []).some((x) => x.productId === p.id)).map((m) => ` · ${m.name} ${fmtMin((m.makes.find((x) => x.productId === p.id) || {}).cycleMin || 0)}/cycle`).join('')}
              </Text>
            </View>
          </View>
          {(p.raws || []).map((r, k) => (
            <View key={k} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFF6EC', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8, marginTop: 8 }}>
              <Text style={{ fontWeight: '800', fontSize: 12, color: colors.text }}>{r.name}</Text>
              <Ionicons name="arrow-forward" size={13} color="#9AA39F" style={{ marginHorizontal: 6 }} />
              <Text style={{ fontWeight: '800', fontSize: 12, color: colors.text, flex: 1 }} numberOfLines={1}>
                {p.name}
              </Text>
              <Text style={{ fontWeight: '800', fontSize: 12, color: ORANGE }}>yield {r.yield}%</Text>
            </View>
          ))}
        </TouchableOpacity>
      ))}
    </>
  );

  const machinesView = () => (
    <>
      {machines.length ? null : <Empty icon="cog-outline" text="Add your machines with capacity per cycle and the cycle time for each product." />}
      {machines.map((m) => (
        <TouchableOpacity key={m.id} onPress={() => setSheet({ kind: 'machine', d: { ...m, count: String(m.count || 1), capacity: String(m.capacity || ''), makes: (m.makes || []).map((x) => ({ ...x, h: String(Math.floor((x.cycleMin || 0) / 60) || ''), mi: String((x.cycleMin || 0) % 60 || '') })) } })} activeOpacity={0.85} style={[{ backgroundColor: '#fff', borderRadius: 20, padding: 14, marginBottom: 10 }, shadow]}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ width: 44, height: 44, borderRadius: 15, backgroundColor: BLUE, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
              <Ionicons name="cog" size={22} color="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>{m.name}</Text>
              <Text style={{ fontSize: 11, color: colors.muted }}>
                {m.count || 1} machine{(m.count || 1) > 1 ? 's' : ''} · capacity {fmtQty(m.capacity || 0)} {m.capUnit || ''} / cycle
              </Text>
            </View>
          </View>
          {(m.makes || []).map((x) => (
            <View key={x.productId} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#EEF3FD', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8, marginTop: 8 }}>
              <Text style={{ flex: 1, fontWeight: '800', fontSize: 12, color: colors.text }}>{pName(x.productId)}</Text>
              <Ionicons name="time-outline" size={14} color={BLUE} />
              <Text style={{ fontWeight: '800', fontSize: 12, color: BLUE, marginLeft: 4 }}>{fmtMin(x.cycleMin || 0)} per cycle</Text>
            </View>
          ))}
        </TouchableOpacity>
      ))}
    </>
  );

  const plansView = () => (
    <>
      {plans.length ? null : <Empty icon="calendar-outline" text={products.length && machines.length ? 'Make a plan: which products, how much, on which machine — it works out cycles, raw material and the delivery date.' : 'Add products and machines first, then make a plan.'} />}
      {plans.map((pl) => {
        const r = runPlan(pl, products, machines);
        return (
          <TouchableOpacity key={pl.id} onPress={() => navigation.navigate('ProdPlan', { eventId, id: pl.id })} activeOpacity={0.85} style={[{ backgroundColor: '#fff', borderRadius: 20, padding: 14, marginBottom: 10 }, shadow]}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ width: 44, height: 44, borderRadius: 15, backgroundColor: ORANGE, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
                <Ionicons name="calendar" size={21} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>{pl.name}</Text>
                <Text style={{ fontSize: 11, color: colors.muted }} numberOfLines={1}>
                  {r.lines.map((l) => `${l.product.name} ${fmtQty(l.qty)} ${l.product.unit}`).join(' · ') || 'No products yet'}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ fontSize: 10, color: colors.muted }}>delivery</Text>
                <Text style={{ fontWeight: '800', color: ORANGE }}>{r.lines.length ? fmtDate(isoOf(r.delivery)).replace(/ \d{4}$/, '') : '—'}</Text>
              </View>
            </View>
          </TouchableOpacity>
        );
      })}
    </>
  );

  const fab = { Products: ['Product', () => setSheet({ kind: 'product', d: { name: '', unit: 'kg', raws: [{ name: '', unit: 'kg', yield: '', productId: null }] } })], Machines: ['Machine', () => setSheet({ kind: 'machine', d: { name: '', count: '1', capacity: '', capUnit: 'kg', makes: [] } })], Plans: ['Plan', () => navigation.navigate('ProdPlan', { eventId })] }[seg];

  const saveProduct = () => {
    const raws = (d.raws || []).filter((r) => (r.name || '').trim()).map((r) => ({ name: r.name.trim(), unit: r.unit || d.unit, yield: Math.min(100, Number(r.yield) || 100), productId: r.productId || null }));
    const data = { name: d.name.trim(), unit: d.unit || 'kg', raws };
    save(() => (d.id ? updatePlanItem(eventId, d.id, profile, data) : addPlanItem(eventId, profile, { kind: 'product', ...data })));
  };
  const saveMachine = () => {
    const makes = (d.makes || []).map((x) => ({ productId: x.productId, cycleMin: (Number(x.h) || 0) * 60 + (Number(x.mi) || 0) })).filter((x) => x.cycleMin > 0);
    const data = { name: d.name.trim(), count: Math.max(1, Number(d.count) || 1), capacity: Number(d.capacity) || 0, capUnit: d.capUnit || 'kg', makes };
    save(() => (d.id ? updatePlanItem(eventId, d.id, profile, data) : addPlanItem(eventId, profile, { kind: 'machine', ...data })));
  };
  const small = { borderWidth: 1, borderColor: '#DDE4E0', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, color: colors.text, backgroundColor: '#fff' };

  return (
    <View>
      <View style={{ flexDirection: 'row', backgroundColor: '#E9EEEB', borderRadius: 16, padding: 4, marginBottom: 14 }}>
        {['Products', 'Machines', 'Plans'].map((t) => (
          <TouchableOpacity key={t} onPress={() => setSeg(t)} style={{ flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 12, backgroundColor: seg === t ? (t === 'Machines' ? BLUE : ORANGE) : 'transparent' }}>
            <Text style={{ fontWeight: '800', color: seg === t ? '#fff' : colors.muted }}>{t}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {seg === 'Products' ? productsView() : seg === 'Machines' ? machinesView() : plansView()}
      <TouchableOpacity onPress={fab[1]} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderStyle: 'dashed', borderColor: segColor, borderRadius: 16, paddingVertical: 13, marginTop: 4 }}>
        <Ionicons name="add" size={18} color={segColor} />
        <Text style={{ color: segColor, fontWeight: '800', marginLeft: 6 }}>Add {fab[0].toLowerCase()}</Text>
      </TouchableOpacity>

      {/* product */}
      <Sheet
        visible={sheet?.kind === 'product'}
        onClose={() => setSheet(null)}
        title={d.id ? 'Product' : 'New product'}
        footer={
          <View style={{ flexDirection: 'row' }}>
            {d.id ? <Button title="Delete" variant="danger" onPress={() => del(d, 'Plans that use it will skip it.')} style={{ flex: 1, marginRight: 8 }} /> : null}
            <Button title="Save product" loading={busy} disabled={!(d.name || '').trim()} onPress={saveProduct} style={{ flex: 2 }} />
          </View>
        }
      >
        {sheet?.kind === 'product' ? (
          <>
            <Input label="Product" value={d.name} onChangeText={(v) => upd({ name: v })} placeholder="e.g. Jaggery" />
            <Text style={{ fontSize: 13, color: colors.muted, marginBottom: 6 }}>Unit</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 }}>
              {UNITS.map((u) => (
                <TouchableOpacity key={u} onPress={() => upd({ unit: u })} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 11, marginRight: 6, marginBottom: 6, backgroundColor: d.unit === u ? ORANGE : '#F0F2F1' }}>
                  <Text style={{ fontWeight: '700', color: d.unit === u ? '#fff' : colors.text }}>{u}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={{ fontWeight: '800', color: colors.text, marginBottom: 6 }}>Raw materials</Text>
            {(d.raws || []).map((r, i) => {
              const setR = (p) => upd({ raws: d.raws.map((x, j) => (j === i ? { ...x, ...p } : x)) });
              const y = Number(r.yield);
              return (
                <View key={i} style={{ backgroundColor: '#FFF6EC', borderRadius: 14, padding: 10, marginBottom: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <TextInput value={r.name} onChangeText={(v) => setR({ name: v, productId: null })} placeholder="Raw material" placeholderTextColor="#9AA39E" style={[small, { flex: 2, marginRight: 6 }]} />
                    <TextInput value={r.unit} onChangeText={(v) => setR({ unit: v })} placeholder="unit" placeholderTextColor="#9AA39E" style={[small, { flex: 1, marginRight: 6 }]} />
                    <TextInput value={r.yield} onChangeText={(v) => setR({ yield: v.replace(/[^0-9.]/g, '') })} keyboardType="decimal-pad" placeholder="yield %" placeholderTextColor="#9AA39E" style={[small, { width: 72, borderColor: ORANGE, fontWeight: '800' }]} />
                    {d.raws.length > 1 ? (
                      <TouchableOpacity onPress={() => upd({ raws: d.raws.filter((_, j) => j !== i) })} hitSlop={8} style={{ marginLeft: 6 }}>
                        <Ionicons name="close-circle" size={20} color="#C9B98A" />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                  {products.filter((p) => p.id !== d.id).length ? (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 }}>
                      {products
                        .filter((p) => p.id !== d.id)
                        .map((p) => (
                          <TouchableOpacity key={p.id} onPress={() => setR({ name: p.name, unit: p.unit, productId: p.id })} style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 9, marginRight: 5, marginTop: 4, backgroundColor: r.productId === p.id ? ORANGE : '#fff' }}>
                            <Text style={{ fontSize: 11, fontWeight: '700', color: r.productId === p.id ? '#fff' : ORANGE }}>use {p.name}</Text>
                          </TouchableOpacity>
                        ))}
                    </View>
                  ) : null}
                  {y > 0 && r.name ? (
                    <Text style={{ fontSize: 12, color: '#7A4A14', marginTop: 6 }}>
                      Yield {y}% → {fmtQty(100 / y)} {r.unit || d.unit} {r.name.toLowerCase()} makes 1 {d.unit} {(d.name || 'product').toLowerCase()}
                    </Text>
                  ) : null}
                </View>
              );
            })}
            <TouchableOpacity onPress={() => upd({ raws: [...(d.raws || []), { name: '', unit: d.unit, yield: '', productId: null }] })} style={{ marginBottom: 8 }}>
              <Text style={{ color: ORANGE, fontWeight: '800' }}>+ Another raw material</Text>
            </TouchableOpacity>
            <Text style={{ fontSize: 11, color: colors.muted }}>Cycle time is set per machine, in Machines.</Text>
          </>
        ) : null}
      </Sheet>

      {/* machine */}
      <Sheet
        visible={sheet?.kind === 'machine'}
        onClose={() => setSheet(null)}
        title={d.id ? 'Machine' : 'New machine'}
        footer={
          <View style={{ flexDirection: 'row' }}>
            {d.id ? <Button title="Delete" variant="danger" onPress={() => del(d, 'Plans that use it will skip those products.')} style={{ flex: 1, marginRight: 8 }} /> : null}
            <Button title="Save machine" loading={busy} disabled={!(d.name || '').trim() || !(Number(d.capacity) > 0)} onPress={saveMachine} style={{ flex: 2 }} />
          </View>
        }
      >
        {sheet?.kind === 'machine' ? (
          <>
            <Input label="Machine" value={d.name} onChangeText={(v) => upd({ name: v })} placeholder="e.g. Boiler" />
            <View style={{ flexDirection: 'row' }}>
              <View style={{ width: 90, marginRight: 8 }}>
                <Input label="How many" value={d.count} onChangeText={(v) => upd({ count: v.replace(/[^0-9]/g, '') })} keyboardType="number-pad" />
              </View>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Input label="Capacity per cycle" value={d.capacity} onChangeText={(v) => upd({ capacity: v.replace(/[^0-9.]/g, '') })} keyboardType="decimal-pad" placeholder="e.g. 500" />
              </View>
              <View style={{ width: 80 }}>
                <Input label="Unit" value={d.capUnit} onChangeText={(v) => upd({ capUnit: v })} />
              </View>
            </View>
            <Text style={{ fontSize: 11, color: colors.muted, marginTop: -6, marginBottom: 12 }}>Capacity = how much product one machine makes in one cycle.</Text>
            <Text style={{ fontWeight: '800', color: colors.text, marginBottom: 6 }}>Products it makes · cycle time</Text>
            {products.length ? null : <Text style={{ color: colors.muted, marginBottom: 8 }}>Add products first.</Text>}
            {products.map((p) => {
              const x = (d.makes || []).find((m) => m.productId === p.id);
              const setX = (pp) => upd({ makes: x ? d.makes.map((m) => (m.productId === p.id ? { ...m, ...pp } : m)) : [...(d.makes || []), { productId: p.id, h: '', mi: '', ...pp }] });
              return (
                <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: x ? '#EEF3FD' : '#F7F8F7', borderRadius: 12, padding: 8, marginBottom: 6 }}>
                  <TouchableOpacity onPress={() => upd({ makes: x ? d.makes.filter((m) => m.productId !== p.id) : [...(d.makes || []), { productId: p.id, h: '', mi: '' }] })} style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                    <Ionicons name={x ? 'checkbox' : 'square-outline'} size={20} color={BLUE} />
                    <Text style={{ marginLeft: 8, fontWeight: '700', color: colors.text }} numberOfLines={1}>
                      {p.name}
                    </Text>
                  </TouchableOpacity>
                  {x ? (
                    <>
                      <TextInput value={x.h} onChangeText={(v) => setX({ h: v.replace(/[^0-9]/g, '') })} keyboardType="number-pad" placeholder="h" placeholderTextColor="#9AA39E" style={[small, { width: 46, textAlign: 'center' }]} />
                      <Text style={{ marginHorizontal: 4, color: colors.muted }}>h</Text>
                      <TextInput value={x.mi} onChangeText={(v) => setX({ mi: v.replace(/[^0-9]/g, '') })} keyboardType="number-pad" placeholder="min" placeholderTextColor="#9AA39E" style={[small, { width: 52, textAlign: 'center' }]} />
                      <Text style={{ marginLeft: 4, color: colors.muted }}>min</Text>
                    </>
                  ) : null}
                </View>
              );
            })}
          </>
        ) : null}
      </Sheet>
    </View>
  );
}
