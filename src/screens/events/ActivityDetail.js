import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Alert, Linking } from 'react-native';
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
import { voiceCall } from '../../utils/call';
import { PURPLE, STAGES, stageOf, shadow, Pill, Stars, PointList } from './planShared';

const blankOpt = () => ({ id: newId(), name: '', price: '', contact: '', phone: '', rating: 0, pros: [], cons: [], note: '' });

// One activity (e.g. Venue, Machines): its options with pros & cons, compare side by side, choose one
export default function ActivityDetail({ navigation, route }) {
  const { profile } = useAuth();
  const { eventId, id } = route.params;
  const ev = useEvent(eventId);
  const plan = usePlan(eventId);
  const [sheet, setSheet] = useState(null); // 'option' | 'info' | 'compare'
  const [d, setD] = useState({});
  const [pick, setPick] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const a = plan && plan.find((p) => p.id === id);
  React.useEffect(() => {
    if (a) navigation.setOptions({ title: a.name });
  }, [a?.name]);
  if (!plan || !ev) return <Loader />;
  if (!a) return <Empty text="This activity was deleted." />;

  const opts = a.options || [];
  const write = async (patch, close = true) => {
    setBusy(true);
    try {
      await updatePlanItem(eventId, id, profile, patch);
      if (close) setSheet(null);
    } catch (e) {
      Alert.alert('Could not save', e.message);
    } finally {
      setBusy(false);
    }
  };
  const saveOpt = () => {
    const o = { ...d, name: d.name.trim(), price: Number(d.price) || 0 };
    const exists = opts.some((x) => x.id === o.id);
    write({ options: exists ? opts.map((x) => (x.id === o.id ? o : x)) : [...opts, o], ...(a.status === 'todo' ? { status: 'comparing' } : {}) });
  };
  const removeOpt = (o) =>
    Alert.alert(`Remove ${o.name}?`, '', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => write({ options: opts.filter((x) => x.id !== o.id), ...(a.chosenId === o.id ? { chosenId: null } : {}) }) },
    ]);
  const choose = (o, why = '') => write({ chosenId: o.id, status: a.status === 'done' ? 'done' : 'final', reason: why || a.reason || '' });
  const members = Object.entries(ev.memberNames || {}).map(([k, v]) => ({ key: k, label: v, icon: 'person-outline' }));
  const st = stageOf(a.status);

  // compare: best value in each row
  const best = (vals, low) => {
    const nums = vals.map((v) => (v == null ? null : Number(v)));
    const ok = nums.filter((v) => v != null && !isNaN(v) && v > 0);
    if (ok.length < 2) return -1;
    const t = low ? Math.min(...ok) : Math.max(...ok);
    return nums.indexOf(t);
  };
  const rows = [
    ['Price', opts.map((o) => (o.price ? money(o.price) : '—')), best(opts.map((o) => o.price || null), true)],
    ['Rating', opts.map((o) => '★'.repeat(o.rating || 0) || '—'), best(opts.map((o) => o.rating || null), false)],
    ['Pros', opts.map((o) => String((o.pros || []).length)), best(opts.map((o) => (o.pros || []).length || null), false)],
    ['Cons', opts.map((o) => String((o.cons || []).length)), best(opts.map((o) => (o.cons || []).length + 1), true)],
  ];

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
              {[a.ownerName ? 'Owner ' + a.ownerName : null, a.due ? 'decide by ' + fmtDate(a.due) : null, a.budget ? 'budget ' + money(a.budget) : null].filter(Boolean).join(' · ') || 'Tap Edit to add owner, date and budget'}
            </Text>
          </View>
          <TouchableOpacity onPress={() => { setD({ name: a.name, budget: a.budget ? String(a.budget) : '', due: a.due || '', owner: a.owner || null, note: a.note || '' }); setSheet('info'); }} hitSlop={8} style={{ padding: 6 }}>
            <Ionicons name="create-outline" size={20} color={PURPLE} />
          </TouchableOpacity>
        </View>

        {/* stage: tap to change */}
        <View style={{ flexDirection: 'row', marginBottom: 4 }}>
          {STAGES.map((s, i) => (
            <TouchableOpacity key={s.key} onPress={() => write({ status: s.key }, false)} style={{ flex: 1, height: 6, borderRadius: 3, marginRight: i < 3 ? 4 : 0, backgroundColor: STAGES.findIndex((x) => x.key === a.status) >= i ? st.color : '#EEF1EF' }} />
          ))}
        </View>
        <View style={{ flexDirection: 'row', marginBottom: 14 }}>
          {STAGES.map((s) => (
            <TouchableOpacity key={s.key} onPress={() => write({ status: s.key }, false)} style={{ flex: 1 }}>
              <Text style={{ fontSize: 10, textAlign: 'center', color: s.key === a.status ? s.color : colors.muted, fontWeight: s.key === a.status ? '800' : '400' }}>{s.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {a.note ? <Text style={{ color: colors.text, marginBottom: 12 }}>{a.note}</Text> : null}
        {a.reason ? (
          <View style={{ backgroundColor: '#EAF7F0', borderRadius: 14, padding: 12, marginBottom: 12 }}>
            <Text style={{ fontSize: 12, fontWeight: '800', color: '#14603F' }}>Why chosen</Text>
            <Text style={{ color: colors.text }}>{a.reason}</Text>
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
          <Text style={{ flex: 1, fontSize: 16, fontWeight: '800', color: colors.text }}>Options · {opts.length}</Text>
          {opts.length > 1 ? (
            <TouchableOpacity onPress={() => { setPick(a.chosenId || opts[0].id); setReason(a.reason || ''); setSheet('compare'); }} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#F2EEFC', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 7, marginRight: 6 }}>
              <Ionicons name="swap-vertical" size={14} color={PURPLE} />
              <Text style={{ color: PURPLE, fontWeight: '800', fontSize: 12, marginLeft: 4 }}>Compare</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity onPress={() => { setD(blankOpt()); setSheet('option'); }} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: PURPLE, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 7 }}>
            <Ionicons name="add" size={14} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12, marginLeft: 3 }}>Option</Text>
          </TouchableOpacity>
        </View>
        {opts.length ? null : <Empty icon="albums-outline" text="Add the vendors or places you are thinking about, with their price, pros and cons." />}
        {[...opts]
          .sort((x, y) => (y.id === a.chosenId) - (x.id === a.chosenId))
          .map((o) => {
            const chosen = o.id === a.chosenId;
            return (
              <View key={o.id} style={[{ backgroundColor: '#fff', borderRadius: 20, padding: 14, marginBottom: 12, borderWidth: 2, borderColor: chosen ? '#1B7F5A' : 'transparent' }, shadow]}>
                <TouchableOpacity activeOpacity={0.8} onPress={() => { setD({ ...blankOpt(), ...o, price: o.price ? String(o.price) : '' }); setSheet('option'); }} style={{ flexDirection: 'row' }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>{o.name}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 3 }}>
                      <Stars value={o.rating} size={13} />
                      {o.contact ? <Text style={{ fontSize: 11, color: colors.muted, marginLeft: 6 }} numberOfLines={1}>{o.contact}</Text> : null}
                    </View>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>{o.price ? money(o.price) : '—'}</Text>
                    {chosen ? <Pill text="✓ Final choice" color="#1B7F5A" /> : null}
                  </View>
                </TouchableOpacity>
                {(o.pros || []).length || (o.cons || []).length ? (
                  <View style={{ flexDirection: 'row', marginTop: 10 }}>
                    <View style={{ flex: 1, backgroundColor: '#F1FAF5', borderRadius: 12, padding: 8, marginRight: 8 }}>
                      {(o.pros || []).map((p, i) => (
                        <Text key={i} style={{ fontSize: 12, color: '#14603F', paddingVertical: 1 }}>✓ {p}</Text>
                      ))}
                      {(o.pros || []).length ? null : <Text style={{ fontSize: 11, color: colors.muted }}>No pros</Text>}
                    </View>
                    <View style={{ flex: 1, backgroundColor: '#FDF2F1', borderRadius: 12, padding: 8 }}>
                      {(o.cons || []).map((p, i) => (
                        <Text key={i} style={{ fontSize: 12, color: '#9B2C2C', paddingVertical: 1 }}>✕ {p}</Text>
                      ))}
                      {(o.cons || []).length ? null : <Text style={{ fontSize: 11, color: colors.muted }}>No cons</Text>}
                    </View>
                  </View>
                ) : null}
                {o.note ? <Text style={{ fontSize: 12, color: colors.text, marginTop: 8 }}>{o.note}</Text> : null}
                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10 }}>
                  {o.phone ? (
                    <TouchableOpacity onPress={() => voiceCall(o.phone, o.contact || o.name)} style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: '#E9F7EF', alignItems: 'center', justifyContent: 'center', marginRight: 8 }}>
                      <Ionicons name="call" size={15} color="#1B7F5A" />
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity onPress={() => removeOpt(o)} style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: '#FDECEA', alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name="trash-outline" size={15} color="#C0392B" />
                  </TouchableOpacity>
                  <View style={{ flex: 1 }} />
                  {chosen ? null : (
                    <TouchableOpacity onPress={() => choose(o)} style={{ backgroundColor: PURPLE, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8 }}>
                      <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>Choose this</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            );
          })}
        <Button
          title="Delete activity"
          variant="outline"
          icon="trash-outline"
          onPress={() =>
            Alert.alert(`Delete ${a.name}?`, 'Its options and notes are removed too.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Delete', style: 'destructive', onPress: () => deletePlanItem(eventId, id).then(() => navigation.goBack()).catch((e) => Alert.alert('Error', e.message)) },
            ])
          }
          style={{ marginTop: 10 }}
        />
      </Screen>

      {/* option form */}
      <Sheet visible={sheet === 'option'} onClose={() => setSheet(null)} title={opts.some((x) => x.id === d.id) ? 'Edit option' : 'New option'} footer={<Button title="Save option" loading={busy} disabled={!(d.name || '').trim()} onPress={saveOpt} />}>
        <Input label="Name (vendor, place, machine…)" value={d.name} onChangeText={(v) => setD({ ...d, name: v })} placeholder="e.g. Royal Lawns, Baner" />
        <Input label="Price (₹)" value={d.price} onChangeText={(v) => setD({ ...d, price: v })} keyboardType="decimal-pad" />
        <View style={{ flexDirection: 'row' }}>
          <View style={{ flex: 1, marginRight: 8 }}>
            <Input label="Contact person" value={d.contact} onChangeText={(v) => setD({ ...d, contact: v })} />
          </View>
          <View style={{ flex: 1 }}>
            <Input label="Phone" value={d.phone} onChangeText={(v) => setD({ ...d, phone: v })} keyboardType="phone-pad" />
          </View>
        </View>
        <Text style={{ fontSize: 13, color: colors.muted, marginBottom: 6 }}>Your rating</Text>
        <View style={{ marginBottom: 12 }}>
          <Stars value={d.rating} size={28} onChange={(v) => setD({ ...d, rating: v })} />
        </View>
        <PointList label="Pros" color="#1B7F5A" items={d.pros} onChange={(v) => setD({ ...d, pros: v })} placeholder="e.g. Parking for 200 cars" />
        <PointList label="Cons" color="#C0392B" items={d.cons} onChange={(v) => setD({ ...d, cons: v })} placeholder="e.g. Far from station" />
        <Input label="Notes" value={d.note} onChangeText={(v) => setD({ ...d, note: v })} multiline placeholder="Distance, what is included, advance asked…" />
      </Sheet>

      {/* activity info */}
      <Sheet visible={sheet === 'info'} onClose={() => setSheet(null)} title="Edit activity" footer={<Button title="Save" loading={busy} disabled={!(d.name || '').trim()} onPress={() => write({ name: d.name.trim(), budget: Number(d.budget) || null, due: d.due || null, owner: d.owner || null, ownerName: d.owner ? ev.memberNames?.[d.owner] || '' : null, note: (d.note || '').trim() })} />}>
        <Input label="Name" value={d.name} onChangeText={(v) => setD({ ...d, name: v })} />
        <Input label="Budget (₹)" value={d.budget} onChangeText={(v) => setD({ ...d, budget: v })} keyboardType="decimal-pad" />
        <DateField label="Decide by" value={d.due || ''} onChange={(v) => setD({ ...d, due: v })} optional />
        {members.length ? <Select label="Owner" value={d.owner || null} options={members} onChange={(k) => setD({ ...d, owner: k })} placeholder="Who looks after it" /> : null}
        <Input label="Notes" value={d.note} onChangeText={(v) => setD({ ...d, note: v })} multiline />
      </Sheet>

      {/* compare */}
      <Sheet
        visible={sheet === 'compare'}
        onClose={() => setSheet(null)}
        title="Compare options"
        footer={<Button title={`Choose ${(opts.find((o) => o.id === pick) || {}).name || ''}`} loading={busy} disabled={!pick} onPress={() => choose(opts.find((o) => o.id === pick), reason.trim())} />}
      >
        <Text style={{ fontSize: 12, color: colors.muted, marginBottom: 8 }}>Best in each row is green. Tap a name to pick it.</Text>
        <View style={{ flexDirection: 'row', paddingBottom: 8 }}>
          <View style={{ width: 70 }} />
          {opts.map((o) => (
            <TouchableOpacity key={o.id} onPress={() => setPick(o.id)} style={{ flex: 1, alignItems: 'center', paddingHorizontal: 2 }}>
              <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: PURPLE, backgroundColor: pick === o.id ? PURPLE : '#fff', alignItems: 'center', justifyContent: 'center', marginBottom: 4 }}>
                {pick === o.id ? <Ionicons name="checkmark" size={13} color="#fff" /> : null}
              </View>
              <Text style={{ fontSize: 12, fontWeight: '800', color: colors.text, textAlign: 'center' }} numberOfLines={2}>
                {o.name}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        {rows.map(([l, vals, b]) => (
          <View key={l} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderTopWidth: 1, borderTopColor: '#EEF1EF' }}>
            <Text style={{ width: 70, fontSize: 12, color: colors.muted }}>{l}</Text>
            {vals.map((v, i) => (
              <Text key={i} style={{ flex: 1, textAlign: 'center', fontSize: 13, fontWeight: i === b ? '800' : '600', color: i === b ? '#1B7F5A' : colors.text }}>
                {v}
              </Text>
            ))}
          </View>
        ))}
        <Input label="Why this one? (goes in the report)" value={reason} onChangeText={setReason} multiline placeholder="e.g. Best price and parking; distance is fine" style={{ marginTop: 12 }} />
      </Sheet>
    </View>
  );
}
