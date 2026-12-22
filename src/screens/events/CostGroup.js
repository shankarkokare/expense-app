import React, { useState } from 'react';
import { View, TouchableOpacity, Alert, ScrollView, Switch } from 'react-native';
import { Text, TextInput } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { usePlan } from '../../hooks';
import { updatePlanItem, newId } from '../../services/plan';
import { Screen, Input, Button, Empty, Loader } from '../../components/ui';
import Sheet from '../../components/Sheet';
import { colors } from '../../theme';
import { money } from '../../utils/format';
import { FREQS, valueAmount } from '../../utils/costs';
import { shadow, Pill } from './planShared';

const COST = '#C0392B';
const freqLabel = (k) => (FREQS.find((f) => f.key === k) || FREQS[0]).short;

// One cost group (e.g. Running costs): its cost items, and the amount of each for every location
export default function CostGroup({ navigation, route }) {
  const { profile } = useAuth();
  const { eventId, actId, subId, groupId } = route.params;
  const plan = usePlan(eventId);
  const [tab, setTab] = useState(route.params.tab || 'Fill in');
  const [item, setItem] = useState(null);
  const [loc, setLoc] = useState(null);
  const [draft, setDraft] = useState({});
  const a = plan && plan.find((p) => p.id === actId);
  const an = a && (a.subs || []).find((s) => s.id === subId);
  const g = an && (an.costGroups || []).find((x) => x.id === groupId);
  React.useEffect(() => {
    if (g) navigation.setOptions({ title: g.name });
  }, [g?.name]);
  if (!plan) return <Loader />;
  if (!a || !an || !g) return <Empty text="This cost group was deleted." />;

  const word = an.optionWord || 'Location';
  const opts = an.options || [];
  const items = g.items || [];
  const costs = (a.costs || {})[subId] || {};
  const color = g.color || COST;
  const cur = loc && opts.some((o) => o.id === loc) ? loc : opts[0] && opts[0].id;
  const write = (patch) => updatePlanItem(eventId, actId, profile, patch).catch((e) => Alert.alert('Could not save', e.message));
  const writeGroup = (p) => write({ subs: (a.subs || []).map((s) => (s.id === subId ? { ...s, costGroups: (s.costGroups || []).map((x) => (x.id === groupId ? { ...x, ...p } : x)) } : s)) });
  const setVal = (oid, iid, v) => write({ [`costs.${subId}.${oid}.${iid}`]: v });
  const saveItem = () => {
    const x = { ...item, name: item.name.trim() };
    writeGroup({ items: items.some((y) => y.id === x.id) ? items.map((y) => (y.id === x.id ? x : y)) : [...items, x] });
    setItem(null);
  };
  const filled = (oid) => items.filter((x) => valueAmount((costs[oid] || {})[x.id]) != null).length;

  const tabs = (
    <View style={{ flexDirection: 'row', backgroundColor: '#E9EEEB', borderRadius: 16, padding: 4, marginBottom: 14 }}>
      {['Fill in', 'Cost items'].map((t) => (
        <TouchableOpacity key={t} onPress={() => setTab(t)} style={{ flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 12, backgroundColor: tab === t ? color : 'transparent' }}>
          <Text style={{ fontWeight: '800', color: tab === t ? '#fff' : colors.muted }}>{t}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );

  const itemsView = () => (
    <>
      {items.length ? null : <Empty icon="list-outline" text="No cost items yet. Add what you will pay, e.g. Rent, Labour." />}
      {items.map((x) => (
        <TouchableOpacity key={x.id} onPress={() => setItem({ ...x })} activeOpacity={0.85} style={[{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 16, padding: 14, marginBottom: 8 }, shadow]}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '800', color: colors.text }}>{x.name}</Text>
            <Text style={{ fontSize: 11, color: colors.muted }}>{x.calc ? 'quantity × rate × days' : 'amount'}</Text>
          </View>
          <Pill text={freqLabel(x.freq)} color={x.freq === 'once' ? '#6D4C41' : COST} />
        </TouchableOpacity>
      ))}
    </>
  );

  const fillView = () => {
    if (!opts.length) return <Empty icon="location-outline" text={`Add ${word.toLowerCase()}s first (the ${word}s tab).`} />;
    if (!items.length) return <Empty icon="list-outline" text="Add cost items first." />;
    const v = costs[cur] || {};
    const numIn = (key, value, onDone, placeholder, w) => (
      <TextInput
        value={draft[key] !== undefined ? draft[key] : value == null ? '' : String(value)}
        onChangeText={(t) => setDraft((dd) => ({ ...dd, [key]: t.replace(/[^0-9.]/g, '') }))}
        onEndEditing={() => {
          if (draft[key] === undefined) return;
          onDone(draft[key].trim());
        }}
        keyboardType="decimal-pad"
        placeholder={placeholder}
        placeholderTextColor="#B9A9A4"
        style={{ width: w, flex: w ? undefined : 1, borderWidth: 1.5, borderColor: value == null || value === '' ? '#F3B8B0' : '#DDE4E0', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8, color: colors.text, fontSize: 15, fontWeight: '700' }}
      />
    );
    return (
      <>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginBottom: 12 }}>
          {opts.map((o) => {
            const on = o.id === cur;
            return (
              <TouchableOpacity key={o.id} onPress={() => { setLoc(o.id); setDraft({}); }} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, marginRight: 6, backgroundColor: on ? color : '#fff' }}>
                <Text style={{ fontWeight: '800', fontSize: 13, color: on ? '#fff' : colors.text }}>{o.name}</Text>
                <Text style={{ fontSize: 10, color: on ? 'rgba(255,255,255,0.85)' : colors.muted }}>
                  {filled(o.id)}/{items.length} filled
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
        {items.map((x) => {
          const val = v[x.id];
          const amt = valueAmount(val);
          const obj = val && typeof val === 'object' ? val : {};
          const setPart = (k, t) => setVal(cur, x.id, { q: obj.q || '', r: obj.r || '', d: obj.d || '', [k]: t === '' ? '' : Number(t) });
          return (
            <View key={x.id} style={[{ backgroundColor: '#fff', borderRadius: 16, padding: 12, marginBottom: 8 }, shadow]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
                <Text style={{ flex: 1, fontWeight: '800', color: colors.text }}>{x.name}</Text>
                <Pill text={freqLabel(x.freq)} color={x.freq === 'once' ? '#6D4C41' : COST} />
              </View>
              {x.calc ? (
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  {numIn(cur + x.id + 'q', obj.q, (t) => setPart('q', t), 'qty', 58)}
                  <Text style={{ marginHorizontal: 4, color: colors.muted }}>×</Text>
                  {numIn(cur + x.id + 'r', obj.r, (t) => setPart('r', t), '₹ rate', 80)}
                  <Text style={{ marginHorizontal: 4, color: colors.muted }}>×</Text>
                  {numIn(cur + x.id + 'd', obj.d, (t) => setPart('d', t), 'days', 58)}
                  <Text style={{ flex: 1, textAlign: 'right', fontSize: 12, fontWeight: '800', color: colors.text }}>{amt != null ? '= ' + money(amt) : ''}</Text>
                </View>
              ) : (
                numIn(cur + x.id, amt, (t) => setVal(cur, x.id, t === '' ? null : Number(t)), 'not entered yet')
              )}
            </View>
          );
        })}
        <Text style={{ fontSize: 11, color: colors.muted, textAlign: 'center', marginTop: 4 }}>Saved as you go · a blank is "not entered", never ₹0</Text>
      </>
    );
  };

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        {tabs}
        {tab === 'Fill in' ? fillView() : itemsView()}
        <View style={{ height: 80 }} />
      </Screen>
      {tab === 'Cost items' ? (
        <TouchableOpacity onPress={() => setItem({ id: newId(), name: '', freq: 'monthly', calc: false })} activeOpacity={0.85} style={{ position: 'absolute', right: 20, bottom: 28, flexDirection: 'row', alignItems: 'center', backgroundColor: color, borderRadius: 24, paddingHorizontal: 18, paddingVertical: 13, elevation: 6 }}>
          <Ionicons name="add" size={20} color="#fff" />
          <Text style={{ color: '#fff', fontWeight: '800', marginLeft: 6 }}>Cost item</Text>
        </TouchableOpacity>
      ) : null}
      <Sheet
        visible={!!item}
        onClose={() => setItem(null)}
        title={item && items.some((y) => y.id === item.id) ? 'Cost item' : 'New cost item'}
        footer={
          <View style={{ flexDirection: 'row' }}>
            {item && items.some((y) => y.id === item.id) ? (
              <Button title="Remove" variant="danger" onPress={() => Alert.alert(`Remove ${item.name}?`, '', [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => { writeGroup({ items: items.filter((y) => y.id !== item.id) }); setItem(null); } }])} style={{ flex: 1, marginRight: 8 }} />
            ) : null}
            <Button title="Save" disabled={!item || !item.name.trim()} onPress={saveItem} style={{ flex: 2 }} />
          </View>
        }
      >
        {item ? (
          <>
            <Input label="Cost" value={item.name} onChangeText={(t) => setItem({ ...item, name: t })} placeholder="e.g. Rent" />
            <Text style={{ fontSize: 13, color: colors.muted, marginBottom: 6 }}>How often is it paid?</Text>
            <View style={{ flexDirection: 'row', marginBottom: 12 }}>
              {FREQS.map((f, i) => (
                <TouchableOpacity key={f.key} onPress={() => setItem({ ...item, freq: f.key })} style={{ flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 12, marginRight: i < 2 ? 6 : 0, backgroundColor: item.freq === f.key ? COST : '#F0F2F1' }}>
                  <Text style={{ fontWeight: '800', color: item.freq === f.key ? '#fff' : colors.text }}>{f.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: colors.text }}>Enter as quantity × rate × days</Text>
                <Text style={{ fontSize: 11, color: colors.muted }}>e.g. 12 labourers × ₹450 × 26 days</Text>
              </View>
              <Switch value={!!item.calc} onValueChange={(v) => setItem({ ...item, calc: v })} trackColor={{ true: COST, false: '#D5DBD8' }} thumbColor="#fff" />
            </View>
          </>
        ) : null}
      </Sheet>
    </View>
  );
}
