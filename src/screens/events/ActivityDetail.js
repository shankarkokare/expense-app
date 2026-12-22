import React, { useState } from 'react';
import { View, TouchableOpacity, Alert } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useEvent, usePlan } from '../../hooks';
import { updatePlanItem, deletePlanItem, newId } from '../../services/plan';
import { Screen, Input, Button, Empty, Loader } from '../../components/ui';
import Sheet from '../../components/Sheet';
import DateField from '../../components/DateField';
import Select from '../../components/Select';
import { colors } from '../../theme';
import { money, fmtDate } from '../../utils/format';
import { overall } from '../../utils/analysis';
import { PURPLE, STAGES, stageOf, shadow, Pill } from './planShared';
import { REQ_COLOR, reqAmount } from './RequirementsDetail';

const TYPES = [
  { key: 'analysis', label: 'Analysis', icon: 'analytics', color: PURPLE, sub: 'Compare locations or vendors on factors and finalise one', names: ['Finalise location', 'Choose vendor', 'Choose machine'] },
  { key: 'requirements', label: 'Requirements', icon: 'cube', color: REQ_COLOR, sub: 'List what is needed with description, quotation and cost', names: ['Requirements', 'Setup needs', 'Equipment'] },
];

// old activities kept their locations on the activity itself: move them into an "Analysis" sub-activity once
function legacySubs(a) {
  if ((a.subs || []).some((s) => s.type)) return null;
  if (!(a.options || []).length && !(a.subs || []).length) return null;
  const id = newId();
  return {
    subs: [{ id, type: 'analysis', name: 'Analysis', optionWord: a.optionWord || 'Location', options: a.options || [], groups: a.subs || [], chosenId: a.chosenId || null, reason: a.reason || '' }],
    values: a.values ? { [id]: a.values } : {},
    options: [],
    chosenId: null,
  };
}

// Activity (e.g. Production location): stage, notes, and its sub-activities — Analysis or Requirements
export default function ActivityDetail({ navigation, route }) {
  const { profile } = useAuth();
  const { eventId, id } = route.params;
  const ev = useEvent(eventId);
  const plan = usePlan(eventId);
  const [sheet, setSheet] = useState(null); // 'info' | 'sub'
  const [d, setD] = useState({});
  const [busy, setBusy] = useState(false);
  const a = plan && plan.find((p) => p.id === id);
  React.useEffect(() => {
    if (a) navigation.setOptions({ title: a.name });
  }, [a?.name]);
  React.useEffect(() => {
    const m = a && legacySubs(a);
    if (m) updatePlanItem(eventId, id, profile, m).catch(() => {});
  }, [a?.id, (a?.subs || []).length, (a?.options || []).length]);
  if (!plan || !ev) return <Loader />;
  if (!a) return <Empty text="This activity was deleted." />;

  const subs = (a.subs || []).filter((s) => s.type);
  const st = stageOf(a.status);
  const members = Object.entries(ev.memberNames || {}).map(([k, v]) => ({ key: k, label: v, icon: 'person-outline' }));
  const write = async (patch) => {
    setBusy(true);
    try {
      await updatePlanItem(eventId, id, profile, patch);
      setSheet(null);
    } catch (e) {
      Alert.alert('Could not save', e.message);
    } finally {
      setBusy(false);
    }
  };
  const open = (s) => navigation.navigate(s.type === 'analysis' ? 'AnalysisDetail' : 'RequirementsDetail', { eventId, actId: id, subId: s.id });
  const addSub = async () => {
    const t = TYPES.find((x) => x.key === d.type);
    const s = t.key === 'analysis' ? { id: newId(), type: 'analysis', name: d.name.trim(), optionWord: /locat|site|plot|land|venue/i.test(d.name) ? 'Location' : /machine/i.test(d.name) ? 'Machine' : 'Vendor', options: [], groups: [], chosenId: null, reason: '' } : { id: newId(), type: 'requirements', name: d.name.trim(), items: [] };
    await write({ subs: [...(a.subs || []), s], ...(a.status === 'todo' ? { status: 'comparing' } : {}) });
    open(s);
  };
  const delSub = (s) =>
    Alert.alert(`Delete ${s.name}?`, 'Everything inside it is removed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => write({ subs: (a.subs || []).filter((x) => x.id !== s.id) }) },
    ]);
  const summary = (s) => {
    if (s.type === 'requirements') {
      const items = s.items || [];
      const est = items.reduce((t, x) => t + reqAmount(x), 0);
      const due = items.filter((x) => !x.paid).reduce((t, x) => t + reqAmount(x), 0);
      return `${items.length} item${items.length === 1 ? '' : 's'}${est ? ` · estimated ${money(est)}` : ''}${due ? ` · to pay ${money(due)}` : ''}`;
    }
    const opts = s.options || [];
    const ch = opts.find((o) => o.id === s.chosenId);
    if (ch) return `Finalised: ${ch.name}`;
    const res = overall(s.groups || [], opts, (a.values || {})[s.id] || {});
    const lead = res.subs.length && res.ranked[0] && res.ranked[0].score > 0 ? res.ranked[0] : null;
    return `${opts.length} ${(s.optionWord || 'option').toLowerCase()}${opts.length === 1 ? '' : 's'}${lead ? ` · leading ${lead.name} (${lead.score}/100)` : ''}`;
  };

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
          <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: a.color || PURPLE, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
            <Ionicons name={a.icon || 'list'} size={23} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 19, fontWeight: '800', color: colors.text }}>{a.name}</Text>
            <Text style={{ fontSize: 12, color: colors.muted }}>
              {[a.ownerName ? 'Owner ' + a.ownerName : null, a.due ? 'decide by ' + fmtDate(a.due) : null, a.budget ? 'budget ' + money(a.budget) : null].filter(Boolean).join(' · ') || 'Tap ✏️ to add owner, date and budget'}
            </Text>
          </View>
          <TouchableOpacity onPress={() => { setD({ name: a.name, budget: a.budget ? String(a.budget) : '', due: a.due || '', owner: a.owner || null, note: a.note || '' }); setSheet('info'); }} hitSlop={8} style={{ padding: 6 }}>
            <Ionicons name="create-outline" size={20} color={PURPLE} />
          </TouchableOpacity>
        </View>
        <View style={{ flexDirection: 'row', marginBottom: 4 }}>
          {STAGES.map((s, i) => (
            <TouchableOpacity key={s.key} onPress={() => write({ status: s.key })} style={{ flex: 1, height: 6, borderRadius: 3, marginRight: i < 3 ? 4 : 0, backgroundColor: STAGES.findIndex((x) => x.key === a.status) >= i ? st.color : '#EEF1EF' }} />
          ))}
        </View>
        <View style={{ flexDirection: 'row', marginBottom: 18 }}>
          {STAGES.map((s) => (
            <TouchableOpacity key={s.key} onPress={() => write({ status: s.key })} style={{ flex: 1 }}>
              <Text style={{ fontSize: 10, textAlign: 'center', color: s.key === a.status ? s.color : colors.muted, fontWeight: s.key === a.status ? '800' : '400' }}>{s.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text, marginBottom: 10 }}>Sub-activities</Text>
        {subs.length ? null : <Empty icon="layers-outline" text="Add an Analysis (to finalise a location or vendor) or Requirements (shed, container… with quotations and costs)." />}
        {subs.map((s) => {
          const t = TYPES.find((x) => x.key === s.type);
          return (
            <TouchableOpacity key={s.id} onPress={() => open(s)} onLongPress={() => delSub(s)} activeOpacity={0.85} style={[{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 20, padding: 14, marginBottom: 10 }, shadow]}>
              <View style={{ width: 44, height: 44, borderRadius: 15, backgroundColor: t.color, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
                <Ionicons name={t.icon} size={21} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>{s.name}</Text>
                <Text style={{ fontSize: 12, color: colors.muted }} numberOfLines={2}>
                  {summary(s)}
                </Text>
              </View>
              <Pill text={t.label} color={t.color} />
              <Ionicons name="chevron-forward" size={16} color="#B5BDB9" style={{ marginLeft: 4 }} />
            </TouchableOpacity>
          );
        })}
        {subs.length ? <Text style={{ fontSize: 11, color: colors.muted, marginBottom: 8 }}>Long-press a sub-activity to delete it.</Text> : null}
        <TouchableOpacity onPress={() => { setD({ type: 'analysis', name: '' }); setSheet('sub'); }} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderStyle: 'dashed', borderColor: PURPLE, borderRadius: 16, paddingVertical: 13, marginBottom: 16 }}>
          <Ionicons name="add" size={18} color={PURPLE} />
          <Text style={{ color: PURPLE, fontWeight: '800', marginLeft: 6 }}>Add sub-activity</Text>
        </TouchableOpacity>
        {a.note ? (
          <View style={[{ backgroundColor: '#fff', borderRadius: 18, padding: 14, marginBottom: 12 }, shadow]}>
            <Text style={{ fontWeight: '800', color: colors.text }}>Notes</Text>
            <Text style={{ color: colors.text, marginTop: 4 }}>{a.note}</Text>
          </View>
        ) : null}
        <Button
          title="Delete activity"
          variant="outline"
          icon="trash-outline"
          onPress={() =>
            Alert.alert(`Delete ${a.name}?`, 'Its sub-activities are removed too.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Delete', style: 'destructive', onPress: () => deletePlanItem(eventId, id).then(() => navigation.goBack()).catch((e) => Alert.alert('Error', e.message)) },
            ])
          }
          style={{ marginTop: 6 }}
        />
      </Screen>

      <Sheet visible={sheet === 'sub'} onClose={() => setSheet(null)} title="Add sub-activity" footer={<Button title="Add" loading={busy} disabled={!(d.name || '').trim()} onPress={addSub} />}>
        <View style={{ flexDirection: 'row', marginBottom: 12 }}>
          {TYPES.map((t, i) => {
            const on = d.type === t.key;
            return (
              <TouchableOpacity key={t.key} onPress={() => setD({ ...d, type: t.key })} activeOpacity={0.85} style={{ flex: 1, padding: 14, borderRadius: 20, marginRight: i ? 0 : 10, borderWidth: 2, borderColor: on ? t.color : '#EEF1EF', backgroundColor: on ? t.color + '12' : '#fff' }}>
                <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: t.color, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={t.icon} size={20} color="#fff" />
                </View>
                <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text, marginTop: 8 }}>{t.label}</Text>
                <Text style={{ fontSize: 11, color: colors.muted, marginTop: 2 }}>{t.sub}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <Input label="Name" value={d.name} onChangeText={(v) => setD({ ...d, name: v })} placeholder={d.type === 'analysis' ? 'e.g. Finalise location' : 'e.g. Requirements'} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: -6 }}>
          {(TYPES.find((t) => t.key === d.type) || TYPES[0]).names.map((n) => (
            <TouchableOpacity key={n} onPress={() => setD({ ...d, name: n })} style={{ backgroundColor: '#F2EEFC', borderRadius: 10, paddingHorizontal: 9, paddingVertical: 5, marginRight: 6, marginBottom: 6 }}>
              <Text style={{ color: PURPLE, fontWeight: '700', fontSize: 11 }}>{n}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </Sheet>

      <Sheet visible={sheet === 'info'} onClose={() => setSheet(null)} title="Edit activity" footer={<Button title="Save" loading={busy} disabled={!(d.name || '').trim()} onPress={() => write({ name: d.name.trim(), budget: Number(d.budget) || null, due: d.due || null, owner: d.owner || null, ownerName: d.owner ? ev.memberNames?.[d.owner] || '' : null, note: (d.note || '').trim() })} />}>
        <Input label="Name" value={d.name} onChangeText={(v) => setD({ ...d, name: v })} />
        <Input label="Budget (₹)" value={d.budget} onChangeText={(v) => setD({ ...d, budget: v })} keyboardType="decimal-pad" />
        <DateField label="Decide by" value={d.due || ''} onChange={(v) => setD({ ...d, due: v })} optional />
        {members.length ? <Select label="Owner" value={d.owner || null} options={members} onChange={(k) => setD({ ...d, owner: k })} placeholder="Who looks after it" /> : null}
        <Input label="Notes" value={d.note} onChangeText={(v) => setD({ ...d, note: v })} multiline />
      </Sheet>
    </View>
  );
}
