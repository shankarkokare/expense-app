import React, { useState } from 'react';
import { View, TouchableOpacity, Alert } from 'react-native';
import { Text, TextInput } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { usePlan } from '../../hooks';
import { addPlanItem, updatePlanItem, deletePlanItem, newId } from '../../services/plan';
import { Screen, Input, Button, Empty, Loader } from '../../components/ui';
import DateField from '../../components/DateField';
import { colors } from '../../theme';
import { todayISO } from '../../utils/format';
import { runPlan, fmtMin, fmtQty, fmtWhen, DAYS } from '../../utils/production';
import { shadow } from './planShared';

const ORANGE = '#E8710A';
const PCOL = ['#B8860B', ORANGE, '#1B7F5A', '#D81B60', '#0E7C9C', '#7B4DD6'];

// Production plan: products × quantity × machine + settings → cycles, time, raw material, delivery date
export default function ProdPlan({ navigation, route }) {
  const { profile } = useAuth();
  const { eventId, id } = route.params;
  const plan = usePlan(eventId);
  const existing = plan && id ? plan.find((p) => p.id === id) : null;
  const [f, setF] = useState(null);
  const [edit, setEdit] = useState(!id);
  const [busy, setBusy] = useState(false);
  React.useEffect(() => {
    if (plan && !f) setF(existing ? { ...existing, lines: (existing.lines || []).map((l) => ({ ...l, qty: String(l.qty) })), gapMin: String(existing.gapMin ?? ''), hoursPerDay: String(existing.hoursPerDay ?? ''), dayStartH: String(existing.dayStartH ?? '') } : { name: '', lines: [], gapMin: '30', hoursPerDay: '10', dayStartH: '8', weeklyOff: 0, startDate: todayISO() });
  }, [!!plan]);
  React.useEffect(() => {
    navigation.setOptions({ title: existing ? existing.name : 'New production plan' });
  }, [existing?.name]);
  if (!plan || !f) return <Loader />;
  if (id && !existing) return <Empty text="This plan was deleted." />;
  const products = plan.filter((p) => p.kind === 'product');
  const machines = plan.filter((p) => p.kind === 'machine');
  const set = (p) => setF((s) => ({ ...s, ...p }));
  const setLine = (i, p) => set({ lines: f.lines.map((l, j) => (j === i ? { ...l, ...p } : l)) });
  const machinesFor = (pid) => machines.filter((m) => (m.makes || []).some((x) => x.productId === pid));
  const data = () => ({ name: (f.name || '').trim() || 'Production plan', lines: f.lines.filter((l) => l.productId && l.machineId && Number(l.qty) > 0).map((l) => ({ id: l.id, productId: l.productId, machineId: l.machineId, qty: Number(l.qty) })), gapMin: Number(f.gapMin) || 0, hoursPerDay: Number(f.hoursPerDay) || 10, dayStartH: Number(f.dayStartH) || 8, weeklyOff: f.weeklyOff == null ? null : Number(f.weeklyOff), startDate: f.startDate || todayISO() });
  const res = runPlan(edit ? data() : existing, products, machines);
  const gapNow = Number((edit ? f : existing).gapMin) || 0;
  const save = async () => {
    const dd = data();
    if (!dd.lines.length) return Alert.alert('Products', 'Add at least one product with quantity and machine.');
    setBusy(true);
    try {
      if (id) await updatePlanItem(eventId, id, profile, dd);
      else {
        const ref = await addPlanItem(eventId, profile, { kind: 'prodplan', ...dd });
        navigation.setParams({ id: ref.id });
      }
      setEdit(false);
    } catch (e) {
      Alert.alert('Could not save', e.message);
    } finally {
      setBusy(false);
    }
  };
  const small = { borderWidth: 1, borderColor: '#DDE4E0', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, color: colors.text, backgroundColor: '#fff' };

  // ---------- edit ----------
  const editor = (
    <>
      <Input label="Plan name" value={f.name} onChangeText={(v) => set({ name: v })} placeholder="e.g. January order" />
      <Text style={{ fontWeight: '800', color: colors.text, marginBottom: 8 }}>Products to make</Text>
      {!products.length || !machines.length ? <Text style={{ color: colors.muted, marginBottom: 10 }}>Add products and machines in Production first.</Text> : null}
      {f.lines.map((l, i) => {
        const p = products.find((x) => x.id === l.productId);
        const ms = l.productId ? machinesFor(l.productId) : [];
        return (
          <View key={l.id} style={[{ backgroundColor: '#fff', borderRadius: 16, padding: 12, marginBottom: 8 }, shadow]}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {products.map((x, k) => (
                <TouchableOpacity key={x.id} onPress={() => setLine(i, { productId: x.id, machineId: machinesFor(x.id)[0] ? machinesFor(x.id)[0].id : null })} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, marginRight: 6, marginBottom: 6, backgroundColor: l.productId === x.id ? PCOL[k % PCOL.length] : '#F0F2F1' }}>
                  <Text style={{ fontWeight: '700', fontSize: 12, color: l.productId === x.id ? '#fff' : colors.text }}>{x.name}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {p ? (
              <>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
                  <TextInput value={l.qty} onChangeText={(v) => setLine(i, { qty: v.replace(/[^0-9.]/g, '') })} keyboardType="decimal-pad" placeholder="quantity" placeholderTextColor="#9AA39E" style={[small, { flex: 1, fontWeight: '800', fontSize: 15 }]} />
                  <Text style={{ marginLeft: 8, color: colors.muted }}>{p.unit}</Text>
                  <TouchableOpacity onPress={() => set({ lines: f.lines.filter((_, j) => j !== i) })} hitSlop={8} style={{ marginLeft: 10 }}>
                    <Ionicons name="trash-outline" size={18} color="#C0392B" />
                  </TouchableOpacity>
                </View>
                <Text style={{ fontSize: 11, color: colors.muted, marginTop: 8, marginBottom: 4 }}>Machine</Text>
                {ms.length ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                    {ms.map((m) => (
                      <TouchableOpacity key={m.id} onPress={() => setLine(i, { machineId: m.id })} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, marginRight: 6, marginBottom: 4, backgroundColor: l.machineId === m.id ? '#2D6CDF' : '#EEF3FD' }}>
                        <Text style={{ fontWeight: '700', fontSize: 12, color: l.machineId === m.id ? '#fff' : '#2D6CDF' }}>
                          {m.name}
                          {(m.count || 1) > 1 ? ` ×${m.count}` : ''}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                ) : (
                  <Text style={{ fontSize: 12, color: '#C0392B' }}>No machine has a cycle time for {p.name}. Set it in Machines.</Text>
                )}
              </>
            ) : null}
          </View>
        );
      })}
      <TouchableOpacity onPress={() => set({ lines: [...f.lines, { id: newId(), productId: null, machineId: null, qty: '' }] })} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderStyle: 'dashed', borderColor: ORANGE, borderRadius: 14, paddingVertical: 11, marginBottom: 14 }}>
        <Ionicons name="add" size={18} color={ORANGE} />
        <Text style={{ color: ORANGE, fontWeight: '800', marginLeft: 6 }}>Add product</Text>
      </TouchableOpacity>
      <Text style={{ fontWeight: '800', color: colors.text, marginBottom: 8 }}>Settings</Text>
      <View style={{ flexDirection: 'row' }}>
        <View style={{ flex: 1, marginRight: 8 }}>
          <Input label="Gap between cycles (min)" value={f.gapMin} onChangeText={(v) => set({ gapMin: v.replace(/[^0-9]/g, '') })} keyboardType="number-pad" />
        </View>
        <View style={{ flex: 1 }}>
          <Input label="Working hours / day" value={f.hoursPerDay} onChangeText={(v) => set({ hoursPerDay: v.replace(/[^0-9.]/g, '') })} keyboardType="decimal-pad" />
        </View>
      </View>
      <View style={{ flexDirection: 'row' }}>
        <View style={{ flex: 1, marginRight: 8 }}>
          <Input label="Work starts at (hour, 0–23)" value={f.dayStartH} onChangeText={(v) => set({ dayStartH: v.replace(/[^0-9.]/g, '') })} keyboardType="decimal-pad" />
        </View>
        <View style={{ flex: 1 }}>
          <DateField label="Start date" value={f.startDate} onChange={(v) => set({ startDate: v })} />
        </View>
      </View>
      <Text style={{ fontSize: 13, color: colors.muted, marginBottom: 6 }}>Weekly off</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 12 }}>
        {[null, 0, 1, 2, 3, 4, 5, 6].map((k) => (
          <TouchableOpacity key={String(k)} onPress={() => set({ weeklyOff: k })} style={{ paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, marginRight: 5, marginBottom: 5, backgroundColor: f.weeklyOff === k ? ORANGE : '#F0F2F1' }}>
            <Text style={{ fontWeight: '700', fontSize: 12, color: f.weeklyOff === k ? '#fff' : colors.text }}>{k == null ? 'None' : DAYS[k]}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </>
  );

  // ---------- result ----------
  const span = Math.max(1, res.delivery - res.start);
  const result = res.lines.length ? (
    <>
      <View style={{ backgroundColor: ORANGE, borderRadius: 24, padding: 16, marginBottom: 12 }}>
        <Text style={{ color: 'rgba(255,255,255,0.9)', fontSize: 12 }}>
          Start {fmtWhen(res.start)}
        </Text>
        <Text style={{ color: '#fff', fontSize: 24, fontWeight: '800', marginTop: 2 }}>Delivery {fmtWhen(res.delivery)}</Text>
        <Text style={{ color: 'rgba(255,255,255,0.9)', fontSize: 12 }}>
          {res.days} working day{res.days === 1 ? '' : 's'}
        </Text>
        <View style={{ flexDirection: 'row', marginTop: 10 }}>
          {[
            ['Cycles', String(res.totalCycles)],
            ['Machine time', fmtMin(res.machineMin)],
          ].map(([a, b], i) => (
            <View key={a} style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 12, padding: 8, marginRight: i ? 0 : 8 }}>
              <Text style={{ color: '#fff', fontSize: 10 }}>{a}</Text>
              <Text style={{ color: '#fff', fontWeight: '800' }}>{b}</Text>
            </View>
          ))}
        </View>
      </View>
      {res.problems.length ? (
        <View style={{ backgroundColor: '#FDECEA', borderRadius: 14, padding: 10, marginBottom: 10 }}>
          {res.problems.map((p, i) => (
            <Text key={i} style={{ color: '#C0392B', fontSize: 12 }}>
              ⚠ {p}
            </Text>
          ))}
        </View>
      ) : null}
      <View style={[{ backgroundColor: '#fff', borderRadius: 18, padding: 14, marginBottom: 10 }, shadow]}>
        <Text style={{ fontWeight: '800', color: colors.text, marginBottom: 6 }}>Raw material needed</Text>
        {res.raws.map((r) => (
          <View key={r.name + r.unit} style={{ flexDirection: 'row', paddingVertical: 4 }}>
            <Text style={{ flex: 1, color: colors.text }}>
              {r.name}
              {r.madeHere != null ? <Text style={{ fontSize: 11, color: colors.muted }}> (made in this plan: {fmtQty(r.madeHere)})</Text> : null}
            </Text>
            <Text style={{ fontWeight: '800', color: r.madeHere != null && r.madeHere < r.qty ? '#C0392B' : colors.text }}>
              {fmtQty(r.qty)} {r.unit}
            </Text>
          </View>
        ))}
      </View>
      {res.lines.map((l, i) => (
        <View key={l.line.id} style={[{ backgroundColor: '#fff', borderRadius: 18, padding: 14, marginBottom: 10 }, shadow]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
            <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: PCOL[i % PCOL.length], alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
              <Ionicons name="cube" size={16} color="#fff" />
            </View>
            <Text style={{ flex: 1, fontWeight: '800', color: colors.text }}>
              {l.product.name} {fmtQty(l.qty)} {l.product.unit}
            </Text>
            <Text style={{ fontSize: 11, color: colors.muted }}>
              {l.machine.name}
              {l.count > 1 ? ` ×${l.count}` : ''}
            </Text>
          </View>
          {[
            ['Cycles', `${l.cycles} (${fmtQty(l.cap)} ${l.machine.capUnit || l.product.unit} each)${l.count > 1 ? ` ÷ ${l.count} machines = ${l.rounds} rounds` : ''}`],
            ['Time', `${l.rounds} × ${fmtMin(l.cycleMin)}${l.rounds > 1 && gapNow ? ` + ${l.rounds - 1} gaps × ${fmtMin(gapNow)}` : ''} = ${fmtMin(l.runMin)}`],
            ...l.raws.map((r) => [`${r.name} needed`, `${fmtQty(r.qty)} ${r.unit} (yield ${r.yieldPct}%)`]),
            ['Starts', fmtWhen(l.start) + (l.deps.length ? ` (after ${l.deps.map((x) => x.product.name).join(', ')})` : '')],
            ['Ready by', fmtWhen(l.end)],
          ].map(([a, b]) => (
            <View key={a} style={{ flexDirection: 'row', paddingVertical: 3 }}>
              <Text style={{ width: 110, fontSize: 12, color: colors.muted }}>{a}</Text>
              <Text style={{ flex: 1, fontSize: 12, fontWeight: '700', color: colors.text, textAlign: 'right' }}>{b}</Text>
            </View>
          ))}
        </View>
      ))}
      <View style={[{ backgroundColor: '#fff', borderRadius: 18, padding: 14, marginBottom: 10 }, shadow]}>
        <Text style={{ fontWeight: '800', color: colors.text, marginBottom: 4 }}>Machine schedule</Text>
        {res.lines.map((l, i) => (
          <View key={l.line.id} style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
            <Text style={{ width: 90, fontSize: 11, fontWeight: '700', color: colors.text }} numberOfLines={1}>
              {l.machine.name}
            </Text>
            <View style={{ flex: 1, height: 12, backgroundColor: '#EEF1EF', borderRadius: 6 }}>
              <View style={{ position: 'absolute', left: `${((l.start - res.start) / span) * 100}%`, width: `${Math.max(2, ((l.end - l.start) / span) * 100)}%`, height: 12, borderRadius: 6, backgroundColor: PCOL[i % PCOL.length] }} />
            </View>
          </View>
        ))}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginLeft: 90, marginTop: 4 }}>
          <Text style={{ fontSize: 9, color: colors.muted }}>{fmtWhen(res.start).split(',')[0]}</Text>
          <Text style={{ fontSize: 9, color: colors.muted }}>{fmtWhen(res.delivery).split(',')[0]}</Text>
        </View>
      </View>
    </>
  ) : null;

  return (
    <Screen
      footer={
        edit ? (
          <Button title="Calculate & save plan" icon="calculator-outline" loading={busy} onPress={save} />
        ) : (
          <View style={{ flexDirection: 'row' }}>
            <Button title="Delete" variant="danger" onPress={() => Alert.alert(`Delete ${existing.name}?`, '', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => deletePlanItem(eventId, id).then(() => navigation.goBack()) }])} style={{ flex: 1, marginRight: 8 }} />
            <Button title="Edit plan" icon="create-outline" onPress={() => setEdit(true)} style={{ flex: 2 }} />
          </View>
        )
      }
    >
      {edit ? (
        <>
          {editor}
          {res.lines.length ? <Text style={{ fontWeight: '800', color: ORANGE, marginBottom: 8 }}>Preview</Text> : null}
          {result}
        </>
      ) : (
        result || <Empty icon="calendar-outline" text="No products in this plan. Tap Edit plan." />
      )}
    </Screen>
  );
}
