import React, { useState } from 'react';
import { View, TouchableOpacity, Alert, Switch } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { usePlan } from '../../hooks';
import { updatePlanItem, newId } from '../../services/plan';
import { Screen, Input, Button, Empty, Loader } from '../../components/ui';
import Sheet from '../../components/Sheet';
import { colors } from '../../theme';
import { money, todayISO } from '../../utils/format';
import { shadow, Pill } from './planShared';

export const REQ_COLOR = '#0E7C9C';
const REQ_SUGGEST = ['Shed', 'Container', 'Tent / pandal', 'Generator', 'Water tank', 'Electricity connection', 'Borewell', 'Fencing', 'Furniture', 'CCTV'];
const blank = (name = '') => ({ id: newId(), name, description: '', quote: '', quoteFrom: '', cost: '', paid: false });
export const reqAmount = (it) => Number(it.cost) || Number(it.quote) || 0;

// Requirements sub-activity: things needed (Shed, Container…), each with a description, tentative quotation and cost
export default function RequirementsDetail({ navigation, route }) {
  const { profile } = useAuth();
  const { eventId, actId, subId } = route.params;
  const plan = usePlan(eventId);
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const a = plan && plan.find((p) => p.id === actId);
  const sub = a && (a.subs || []).find((s) => s.id === subId);
  React.useEffect(() => {
    if (sub) navigation.setOptions({ title: sub.name });
  }, [sub?.name]);
  if (!plan) return <Loader />;
  if (!a || !sub) return <Empty text="This list was deleted." />;
  const items = sub.items || [];
  const write = async (list) => {
    setBusy(true);
    try {
      await updatePlanItem(eventId, actId, profile, { subs: (a.subs || []).map((s) => (s.id === subId ? { ...s, items: list } : s)) });
      setD(null);
    } catch (e) {
      Alert.alert('Could not save', e.message);
    } finally {
      setBusy(false);
    }
  };
  const save = () => {
    const it = { ...d, name: d.name.trim(), description: d.description.trim(), quoteFrom: d.quoteFrom.trim(), quote: Number(d.quote) || 0, cost: Number(d.cost) || 0, paidOn: d.paid ? d.paidOn || todayISO() : null };
    write(items.some((x) => x.id === it.id) ? items.map((x) => (x.id === it.id ? it : x)) : [...items, it]);
  };
  const quoted = items.reduce((t, x) => t + (Number(x.quote) || 0), 0);
  const cost = items.reduce((t, x) => t + reqAmount(x), 0);
  const unpaid = items.filter((x) => !x.paid).reduce((t, x) => t + reqAmount(x), 0);
  const unused = REQ_SUGGEST.filter((n) => !items.some((x) => x.name === n));
  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <View style={{ flexDirection: 'row', marginBottom: 14 }}>
          {[
            ['Quotations', money(quoted), colors.text],
            ['Estimated', money(cost), colors.text],
            ['To pay', money(unpaid), '#E8710A'],
          ].map(([l, v, c], i) => (
            <View key={l} style={[{ flex: 1, backgroundColor: '#fff', borderRadius: 16, padding: 12, marginRight: i < 2 ? 8 : 0 }, shadow]}>
              <Text style={{ fontSize: 11, color: colors.muted }}>{l}</Text>
              <Text style={{ fontSize: 16, fontWeight: '800', color: c }} numberOfLines={1} adjustsFontSizeToFit>
                {v}
              </Text>
            </View>
          ))}
        </View>
        {items.length ? null : <Empty icon="construct-outline" text="List what is needed (shed, container…) with a description, the quotation and the cost." />}
        {items.map((it) => (
          <TouchableOpacity key={it.id} onPress={() => setD({ ...blank(), ...it, quote: it.quote ? String(it.quote) : '', cost: it.cost ? String(it.cost) : '' })} activeOpacity={0.85} style={[{ backgroundColor: '#fff', borderRadius: 20, padding: 14, marginBottom: 10, opacity: it.paid ? 0.7 : 1 }, shadow]}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: REQ_COLOR + '18', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
                <Ionicons name="cube-outline" size={19} color={REQ_COLOR} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>{it.name}</Text>
                {it.quoteFrom ? <Text style={{ fontSize: 11, color: colors.muted }}>Quote from {it.quoteFrom}</Text> : null}
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>{reqAmount(it) ? money(reqAmount(it)) : '—'}</Text>
                {it.paid ? <Pill text="Paid" color="#1B7F5A" /> : it.cost ? <Text style={{ fontSize: 10, color: colors.muted }}>cost</Text> : it.quote ? <Text style={{ fontSize: 10, color: '#E8710A' }}>tentative</Text> : null}
              </View>
            </View>
            {it.description ? <Text style={{ fontSize: 13, color: colors.text, marginTop: 8 }}>{it.description}</Text> : null}
            {it.quote && it.cost && Number(it.quote) !== Number(it.cost) ? (
              <Text style={{ fontSize: 11, color: colors.muted, marginTop: 6 }}>
                Quoted {money(it.quote)} · cost {money(it.cost)} ({Number(it.cost) > Number(it.quote) ? '+' : '−'}
                {money(Math.abs(it.cost - it.quote))})
              </Text>
            ) : null}
          </TouchableOpacity>
        ))}
        {unused.length ? (
          <>
            <Text style={{ fontSize: 12, color: colors.muted, marginTop: 6, marginBottom: 6 }}>Suggested — tap to add</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {unused.map((n) => (
                <TouchableOpacity key={n} onPress={() => setD(blank(n))} style={{ borderWidth: 1.5, borderStyle: 'dashed', borderColor: REQ_COLOR + '88', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 7, marginRight: 6, marginBottom: 6 }}>
                  <Text style={{ color: REQ_COLOR, fontWeight: '700', fontSize: 12 }}>+ {n}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        ) : null}
        <Text style={{ fontSize: 11, color: colors.muted, marginTop: 10 }}>Requirement costs also show in the event's Payments tab. Where there is no cost yet, the quotation is used.</Text>
        <View style={{ height: 80 }} />
      </Screen>
      <TouchableOpacity onPress={() => setD(blank())} activeOpacity={0.85} style={{ position: 'absolute', right: 20, bottom: 28, flexDirection: 'row', alignItems: 'center', backgroundColor: REQ_COLOR, borderRadius: 24, paddingHorizontal: 18, paddingVertical: 13, elevation: 6 }}>
        <Ionicons name="add" size={20} color="#fff" />
        <Text style={{ color: '#fff', fontWeight: '800', marginLeft: 6 }}>Requirement</Text>
      </TouchableOpacity>
      <Sheet
        visible={!!d}
        onClose={() => setD(null)}
        title={d && items.some((x) => x.id === d.id) ? 'Requirement' : 'New requirement'}
        footer={
          <View style={{ flexDirection: 'row' }}>
            {d && items.some((x) => x.id === d.id) ? <Button title="Delete" variant="danger" onPress={() => Alert.alert(`Delete ${d.name}?`, '', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => write(items.filter((x) => x.id !== d.id)) }])} style={{ flex: 1, marginRight: 8 }} /> : null}
            <Button title="Save" loading={busy} disabled={!d || !d.name.trim()} onPress={save} style={{ flex: 2 }} />
          </View>
        }
      >
        {d ? (
          <>
            <Input label="Requirement" value={d.name} onChangeText={(v) => setD({ ...d, name: v })} placeholder="e.g. Shed" />
            <Input label="Description" value={d.description} onChangeText={(v) => setD({ ...d, description: v })} multiline placeholder="Size, material, how many… e.g. 40×20 ft GI sheet shed" />
            <View style={{ flexDirection: 'row' }}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Input label="Tentative quotation (₹)" value={d.quote} onChangeText={(v) => setD({ ...d, quote: v })} keyboardType="decimal-pad" />
              </View>
              <View style={{ flex: 1 }}>
                <Input label="Quote from" value={d.quoteFrom} onChangeText={(v) => setD({ ...d, quoteFrom: v })} placeholder="Vendor" />
              </View>
            </View>
            <Input label="Final cost (₹)" value={d.cost} onChangeText={(v) => setD({ ...d, cost: v })} keyboardType="decimal-pad" placeholder="when it is fixed" />
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
              <Text style={{ flex: 1, fontWeight: '700', color: colors.text }}>Paid</Text>
              <Switch value={!!d.paid} onValueChange={(v) => setD({ ...d, paid: v })} trackColor={{ true: '#1B7F5A', false: '#D5DBD8' }} thumbColor="#fff" />
            </View>
          </>
        ) : null}
      </Sheet>
    </View>
  );
}
