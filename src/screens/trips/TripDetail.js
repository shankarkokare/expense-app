import React, { useEffect, useState } from 'react';
import { View, TouchableOpacity, Alert, Share, ScrollView } from 'react-native';
import { Text, TextInput } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useTrip, useTripItems, useTripPlans } from '../../hooks';
import { saveTripItem, deleteTripItem, setTripStatus, deleteTrip, saveTripPlan, deleteTripPlan, addTripGuest, newId } from '../../services/plan';
import { updateDoc, doc } from 'firebase/firestore';
import { db } from '../../firebase';
import { Screen, Input, Button, Empty, Loader } from '../../components/ui';
import Sheet from '../../components/Sheet';
import DateField from '../../components/DateField';
import { colors } from '../../theme';
import { money, fmtDate, todayISO } from '../../utils/format';
import { balances, settleUp, sharesOf, tripSpent, r2 } from '../../utils/tripSplit';
import { shareTripReport, tripText } from '../../utils/planPdf';
import { TEAL, TRIP_CATS, catOf, typeOf, initials, colorOf } from './tripShared';

const SPLITS = [
  { key: 'equal', label: 'Equal' },
  { key: 'exact', label: 'Exact ₹' },
  { key: 'shares', label: 'Shares' },
];

export default function TripDetail({ navigation, route }) {
  const { profile } = useAuth();
  const id = route.params.id;
  const trip = useTrip(id);
  const items = useTripItems(id);
  const plans = useTripPlans(id);
  const [pl, setPl] = useState(null); // day plan being added / edited
  const [guest, setGuest] = useState('');
  const [tab, setTab] = useState('Expenses');
  const [f, setF] = useState(null); // expense being added / edited
  const [busy, setBusy] = useState(false);
  // keep the trip's total on the trip card
  useEffect(() => {
    if (trip && items && Math.round(trip.spent || 0) !== Math.round(tripSpent(items))) updateDoc(doc(db, 'trips', id), { spent: tripSpent(items) }).catch(() => {});
  }, [items, trip?.spent]);
  if (trip === false) return <Empty text="This trip was deleted or you don't have access." />;
  if (!trip || !items || !plans) return <Loader />;

  const people = trip.people || [];
  const nameOf = (pid) => (people.find((p) => p.id === pid) || {}).name || '?';
  const me = (people.find((p) => p.uid === profile.id) || people[0] || {}).id;
  const bal = balances(people, items);
  const plan = settleUp(bal);
  const spent = tripSpent(items);
  const ty = typeOf(trip.type);
  const Av = ({ pid, size = 30 }) => (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colorOf(people, pid), alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#fff', fontWeight: '800', fontSize: size * 0.36 }}>{initials(nameOf(pid))}</Text>
    </View>
  );

  const openNew = () => setF({ id: null, amount: '', title: '', cat: 'food', date: todayISO(), paidBy: me, mode: 'equal', parts: Object.fromEntries(people.map((p) => [p.id, '1'])) });
  const openEdit = (it) =>
    setF({ id: it.id, amount: String(it.amount), title: it.title || '', cat: it.cat || 'other', date: it.date || todayISO(), paidBy: it.paidBy, mode: it.split?.mode || 'equal', parts: Object.fromEntries(Object.entries(it.split?.parts || {}).map(([k, v]) => [k, String(v)])) });
  const upd = (p) => setF((s) => ({ ...s, ...p }));
  const preview = f ? sharesOf({ amount: Number(f.amount), split: { mode: f.mode, parts: Object.fromEntries(Object.entries(f.parts).map(([k, v]) => [k, Number(v) || 0])) } }) : {};
  const exactLeft = f && f.mode === 'exact' ? r2((Number(f.amount) || 0) - Object.values(f.parts).reduce((t, v) => t + (Number(v) || 0), 0)) : 0;
  const saveExp = async () => {
    if (!(Number(f.amount) > 0)) return Alert.alert('Amount', 'Enter the amount.');
    const parts = Object.fromEntries(Object.entries(f.parts).filter(([, v]) => Number(v) > 0).map(([k, v]) => [k, Number(v)]));
    if (!Object.keys(parts).length) return Alert.alert('Split', 'Choose who shares this expense.');
    if (f.mode === 'exact' && Math.abs(exactLeft) > 0.5) return Alert.alert('Split', `The amounts must add up to ${money(f.amount)}. ${exactLeft > 0 ? money(exactLeft) + ' is not given to anyone.' : money(-exactLeft) + ' too much.'}`);
    setBusy(true);
    try {
      await saveTripItem(id, f.id, profile, { kind: 'expense', amount: Number(f.amount), title: f.title.trim() || catOf(f.cat).label, cat: f.cat, catLabel: catOf(f.cat).label, date: f.date, paidBy: f.paidBy, split: { mode: f.mode, parts } });
      setF(null);
    } catch (e) {
      Alert.alert('Could not save', e.message);
    } finally {
      setBusy(false);
    }
  };
  const settle = (p) =>
    Alert.alert('Mark as paid?', `${p.fromName} paid ${p.toName} ${money(p.amount)}`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Yes, paid', onPress: () => saveTripItem(id, null, profile, { kind: 'settle', from: p.from, to: p.to, amount: p.amount, date: todayISO() }).catch((e) => Alert.alert('Error', e.message)) },
    ]);
  // trip dates (max 60) for the date strip; planned days only in the list
  const tripDays = (() => {
    if (!trip.startDate) return [];
    const out = [];
    const end = trip.endDate && trip.endDate >= trip.startDate ? trip.endDate : trip.startDate;
    const d = new Date(trip.startDate + 'T00:00:00');
    while (out.length < 60) {
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      out.push(iso);
      if (iso >= end) break;
      d.setDate(d.getDate() + 1);
    }
    return out;
  })();
  const planDays = [...new Set(plans.map((x) => x.date))].sort();
  const savePl = async () => {
    if (!pl.title.trim()) return Alert.alert('Plan', 'What is planned?');
    setBusy(true);
    try {
      await saveTripPlan(id, pl.id || null, profile, { date: pl.date, time: (pl.time || '').trim(), title: pl.title.trim(), place: (pl.place || '').trim(), note: (pl.note || '').trim(), done: !!pl.done });
      setPl(null);
    } catch (e) {
      Alert.alert('Could not save', e.message);
    } finally {
      setBusy(false);
    }
  };
  const addGuestNow = async () => {
    const n = guest.trim();
    if (!n) return;
    const p = { id: newId(), name: n, uid: null };
    try {
      await addTripGuest(id, [...people, p], profile);
      setF((s) => (s ? { ...s, parts: { ...s.parts, [p.id]: s.mode === 'exact' ? '' : '1' } } : s));
      setGuest('');
    } catch (e) {
      Alert.alert('Could not add', e.message);
    }
  };
  const exps = items.filter((i) => i.kind !== 'settle').sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const settles = items.filter((i) => i.kind === 'settle');

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <View style={{ backgroundColor: ty.color, borderRadius: 26, padding: 18, marginBottom: 14, overflow: 'hidden' }}>
          <View style={{ position: 'absolute', right: -30, top: -40, width: 120, height: 120, borderRadius: 60, backgroundColor: 'rgba(255,255,255,0.1)' }} />
          <Text style={{ color: 'rgba(255,255,255,0.9)', fontSize: 12 }}>
            {trip.name} · {trip.type}
            {trip.startDate ? ' · ' + fmtDate(trip.startDate) : ''}
            {trip.endDate && trip.endDate !== trip.startDate ? ' – ' + fmtDate(trip.endDate) : ''}
          </Text>
          <Text style={{ color: '#fff', fontSize: 30, fontWeight: '800', marginTop: 4 }}>{money(spent)}</Text>
          <Text style={{ color: 'rgba(255,255,255,0.9)', fontSize: 12 }}>
            spent by {people.length} {people.length === 1 ? 'person' : 'people'}
            {trip.budget ? ` · budget ${money(trip.budget)}` : ''}
            {trip.status === 'settled' ? ' · settled ✓' : ''}
          </Text>
        </View>

        <View style={{ flexDirection: 'row', backgroundColor: '#E9EEEB', borderRadius: 16, padding: 4, marginBottom: 14 }}>
          {['Plan', 'Expenses', 'Balances', 'More'].map((t) => (
            <TouchableOpacity key={t} onPress={() => setTab(t)} style={{ flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 12, backgroundColor: tab === t ? TEAL : 'transparent' }}>
              <Text style={{ fontWeight: '800', color: tab === t ? '#fff' : colors.muted }}>{t}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {tab === 'Plan' ? (
          <>
            {tripDays.length ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginBottom: 14 }}>
                {tripDays.map((day) => {
                  const n = plans.filter((x) => x.date === day).length;
                  const dt = new Date(day + 'T00:00:00');
                  return (
                    <TouchableOpacity key={day} onPress={() => setPl({ date: day, time: '', title: '', place: '', note: '' })} style={{ width: 54, alignItems: 'center', paddingVertical: 8, borderRadius: 16, marginRight: 6, backgroundColor: n ? TEAL : '#fff' }}>
                      <Text style={{ fontSize: 10, fontWeight: '700', color: n ? 'rgba(255,255,255,0.85)' : colors.muted }}>{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dt.getDay()]}</Text>
                      <Text style={{ fontSize: 18, fontWeight: '800', color: n ? '#fff' : colors.text }}>{dt.getDate()}</Text>
                      <Text style={{ fontSize: 10, color: n ? '#fff' : '#B5BDB9' }}>{n ? `${n} plan${n === 1 ? '' : 's'}` : '+'}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : null}
            {plans.length ? null : <Empty icon="calendar-outline" text={tripDays.length ? 'Tap a date above, or + Plan, to plan that day.' : 'Tap + Plan to add what you will do on a date.'} />}
            {planDays.map((day) => (
              <View key={day} style={{ marginBottom: 14 }}>
                <Text style={{ fontWeight: '800', color: TEAL, marginBottom: 6 }}>
                  {fmtDate(day)}
                  {tripDays.indexOf(day) >= 0 ? `  ·  Day ${tripDays.indexOf(day) + 1}` : ''}
                </Text>
                {plans
                  .filter((x) => x.date === day)
                  .sort((x, y) => (x.time || '99').localeCompare(y.time || '99'))
                  .map((x) => (
                    <TouchableOpacity key={x.id} onPress={() => setPl({ ...x })} style={{ flexDirection: 'row', backgroundColor: '#fff', borderRadius: 16, padding: 12, marginBottom: 6, opacity: x.done ? 0.55 : 1 }}>
                      <View style={{ width: 52 }}>
                        <Text style={{ fontWeight: '800', color: colors.text, fontSize: 12 }}>{x.time || '—'}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontWeight: '800', color: colors.text, textDecorationLine: x.done ? 'line-through' : 'none' }}>{x.title}</Text>
                        {x.place ? (
                          <Text style={{ fontSize: 12, color: colors.muted }}>
                            <Ionicons name="location-outline" size={11} /> {x.place}
                          </Text>
                        ) : null}
                        {x.note ? <Text style={{ fontSize: 12, color: colors.text, marginTop: 2 }}>{x.note}</Text> : null}
                      </View>
                      <TouchableOpacity onPress={() => saveTripPlan(id, x.id, profile, { done: !x.done })} hitSlop={8}>
                        <Ionicons name={x.done ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={TEAL} />
                      </TouchableOpacity>
                    </TouchableOpacity>
                  ))}
              </View>
            ))}
          </>
        ) : null}
        {tab === 'Expenses' ? (
          <>
            {exps.length ? null : <Empty icon="receipt-outline" text="No expenses yet. Tap + Expense." />}
            {exps.map((it, i) => {
              const c = catOf(it.cat);
              const s = sharesOf(it);
              return (
                <TouchableOpacity key={it.id} onPress={() => openEdit(it)} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 18, padding: 12, marginBottom: 8 }}>
                  <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: c.color + '18', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
                    <Ionicons name={c.icon} size={19} color={c.color} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '800', color: colors.text }} numberOfLines={1}>
                      {it.title}
                    </Text>
                    <Text style={{ fontSize: 11, color: colors.muted }} numberOfLines={1}>
                      {it.date ? fmtDate(it.date) + ' · ' : ''}
                      {nameOf(it.paidBy)} paid · split {Object.keys(s).length}
                    </Text>
                  </View>
                  <Text style={{ fontWeight: '800', color: colors.text }}>{money(it.amount)}</Text>
                </TouchableOpacity>
              );
            })}
            {settles.length ? (
              <>
                <Text style={{ fontSize: 12, color: colors.muted, marginTop: 8, marginBottom: 6 }}>Settle-ups</Text>
                {settles.map((it) => (
                  <View key={it.id} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#F3F6F4', borderRadius: 14, padding: 10, marginBottom: 6 }}>
                    <Ionicons name="checkmark-done" size={16} color="#1B7F5A" />
                    <Text style={{ flex: 1, marginLeft: 8, color: colors.text }}>
                      {nameOf(it.from)} paid {nameOf(it.to)}
                    </Text>
                    <Text style={{ fontWeight: '800', color: colors.text, marginRight: 8 }}>{money(it.amount)}</Text>
                    <TouchableOpacity onPress={() => Alert.alert('Undo this settle-up?', '', [{ text: 'Cancel', style: 'cancel' }, { text: 'Undo', style: 'destructive', onPress: () => deleteTripItem(id, it.id) }])} hitSlop={8}>
                      <Ionicons name="close-circle" size={18} color="#C5CCC8" />
                    </TouchableOpacity>
                  </View>
                ))}
              </>
            ) : null}
          </>
        ) : null}
        {tab === 'Balances' ? (
          <>
            <View style={{ backgroundColor: '#fff', borderRadius: 22, paddingHorizontal: 14, marginBottom: 14 }}>
              {bal.map((b, i) => (
                <View key={b.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderTopWidth: i ? 1 : 0, borderTopColor: '#EEF1EF' }}>
                  <Av pid={b.id} size={34} />
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={{ fontWeight: '700', color: colors.text }}>
                      {b.name}
                      {b.uid ? '' : ' (guest)'}
                    </Text>
                    <Text style={{ fontSize: 11, color: colors.muted }}>
                      paid {money(b.paid)} · share {money(b.share)}
                    </Text>
                  </View>
                  <Text style={{ fontWeight: '800', color: Math.abs(b.net) < 1 ? colors.muted : b.net > 0 ? '#1B7F5A' : '#C0392B' }}>{Math.abs(b.net) < 1 ? 'settled' : `${b.net > 0 ? 'gets' : 'owes'} ${money(Math.abs(b.net))}`}</Text>
                </View>
              ))}
            </View>
            <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text, marginBottom: 8 }}>{plan.length ? `Who pays whom · ${plan.length} payment${plan.length === 1 ? '' : 's'}` : 'Everyone is settled ✓'}</Text>
            {plan.length ? (
              <View style={{ backgroundColor: '#fff', borderRadius: 22, paddingHorizontal: 14 }}>
                {plan.map((p, i) => (
                  <View key={i} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: '#EEF1EF' }}>
                    <Av pid={p.from} size={26} />
                    <Text style={{ fontWeight: '700', color: colors.text, marginLeft: 6 }} numberOfLines={1}>
                      {p.fromName}
                    </Text>
                    <Ionicons name="arrow-forward" size={14} color={colors.muted} style={{ marginHorizontal: 6 }} />
                    <Av pid={p.to} size={26} />
                    <Text style={{ flex: 1, fontWeight: '700', color: colors.text, marginLeft: 6 }} numberOfLines={1}>
                      {p.toName}
                    </Text>
                    <Text style={{ fontWeight: '800', color: colors.text, marginRight: 8 }}>{money(p.amount)}</Text>
                    <TouchableOpacity onPress={() => settle(p)} style={{ backgroundColor: TEAL + '18', borderRadius: 10, paddingHorizontal: 9, paddingVertical: 5 }}>
                      <Text style={{ color: TEAL, fontWeight: '800', fontSize: 11 }}>Settle</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            ) : null}
          </>
        ) : null}
        {tab === 'More' ? (
          <>
            <Button title="Share PDF report" icon="document-text-outline" loading={busy} onPress={async () => { setBusy(true); try { await shareTripReport(trip, items, profile.name); } catch (e) { Alert.alert('Could not create the report', e.message); } finally { setBusy(false); } }} style={{ marginBottom: 10 }} />
            <Button title="Send summary on WhatsApp" variant="light" icon="logo-whatsapp" onPress={() => Share.share({ message: tripText(trip, items) })} style={{ marginBottom: 10 }} />
            <Button title="Edit trip & people" variant="outline" icon="create-outline" onPress={() => navigation.navigate('TripForm', { trip })} style={{ marginBottom: 10 }} />
            <Button title={trip.status === 'settled' ? 'Reopen trip' : 'Mark trip settled'} variant="outline" icon={trip.status === 'settled' ? 'refresh' : 'checkmark-done'} onPress={() => setTripStatus(id, profile, trip.status === 'settled' ? 'active' : 'settled')} style={{ marginBottom: 10 }} />
            {trip.createdBy === profile.id || profile.role === 'admin' ? (
              <Button title="Delete trip" variant="danger" icon="trash-outline" onPress={() => Alert.alert(`Delete ${trip.name}?`, 'The trip is removed for everyone.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => deleteTrip(id).then(() => navigation.goBack()) }])} />
            ) : null}
          </>
        ) : null}
        <View style={{ height: 80 }} />
      </Screen>
      {tab === 'Plan' ? (
        <TouchableOpacity onPress={() => setPl({ date: tripDays[0] || todayISO(), time: '', title: '', place: '', note: '' })} activeOpacity={0.85} style={{ position: 'absolute', right: 20, bottom: 28, flexDirection: 'row', alignItems: 'center', backgroundColor: TEAL, borderRadius: 24, paddingHorizontal: 18, paddingVertical: 13, elevation: 6 }}>
          <Ionicons name="add" size={20} color="#fff" />
          <Text style={{ color: '#fff', fontWeight: '800', marginLeft: 6 }}>Plan</Text>
        </TouchableOpacity>
      ) : null}
      {tab === 'Expenses' ? (
        <TouchableOpacity onPress={openNew} activeOpacity={0.85} style={{ position: 'absolute', right: 20, bottom: 28, flexDirection: 'row', alignItems: 'center', backgroundColor: TEAL, borderRadius: 24, paddingHorizontal: 18, paddingVertical: 13, elevation: 6 }}>
          <Ionicons name="add" size={20} color="#fff" />
          <Text style={{ color: '#fff', fontWeight: '800', marginLeft: 6 }}>Expense</Text>
        </TouchableOpacity>
      ) : null}

      <Sheet
        visible={!!pl}
        onClose={() => setPl(null)}
        title={pl && pl.id ? 'Plan' : 'Plan for a day'}
        footer={
          <View style={{ flexDirection: 'row' }}>
            {pl && pl.id ? <Button title="Delete" variant="danger" onPress={() => deleteTripPlan(id, pl.id).then(() => setPl(null))} style={{ flex: 1, marginRight: 8 }} /> : null}
            <Button title="Save" loading={busy} onPress={savePl} style={{ flex: 2 }} />
          </View>
        }
      >
        {pl ? (
          <>
            <DateField label="Date" value={pl.date} onChange={(v) => setPl({ ...pl, date: v })} />
            <Input label="Time (optional)" value={pl.time} onChangeText={(v) => setPl({ ...pl, time: v })} placeholder="e.g. 09:30" />
            <Input label="What" value={pl.title} onChangeText={(v) => setPl({ ...pl, title: v })} placeholder="e.g. Beach and lunch at Baga" />
            <Input label="Place (optional)" value={pl.place} onChangeText={(v) => setPl({ ...pl, place: v })} />
            <Input label="Note (optional)" value={pl.note} onChangeText={(v) => setPl({ ...pl, note: v })} multiline placeholder="Booking number, who drives…" />
          </>
        ) : null}
      </Sheet>

      <Sheet
        visible={!!f}
        onClose={() => setF(null)}
        title={f && f.id ? 'Edit expense' : 'Add trip expense'}
        footer={
          <View style={{ flexDirection: 'row' }}>
            {f && f.id ? <Button title="Delete" variant="danger" onPress={() => deleteTripItem(id, f.id).then(() => setF(null))} style={{ flex: 1, marginRight: 8 }} /> : null}
            <Button title="Save" loading={busy} onPress={saveExp} style={{ flex: 2 }} />
          </View>
        }
      >
        {f ? (
          <>
            <Input label="Amount (₹)" value={f.amount} onChangeText={(v) => upd({ amount: v })} keyboardType="decimal-pad" style={{ fontSize: 22, fontWeight: '800' }} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 }}>
              {TRIP_CATS.map((c) => {
                const on = f.cat === c.key;
                return (
                  <TouchableOpacity key={c.key} onPress={() => upd({ cat: c.key })} style={{ alignItems: 'center', width: 52 }}>
                    <View style={{ width: 44, height: 44, borderRadius: 15, backgroundColor: on ? c.color : c.color + '18', alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name={c.icon} size={19} color={on ? '#fff' : c.color} />
                    </View>
                    <Text style={{ fontSize: 10, fontWeight: '700', color: colors.text, marginTop: 3 }}>{c.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Input label="What (optional)" value={f.title} onChangeText={(v) => upd({ title: v })} placeholder="e.g. Dinner at beach shack" />
            <DateField label="Date" value={f.date} onChange={(v) => upd({ date: v })} />
            <Text style={{ fontWeight: '800', color: colors.text, marginBottom: 8 }}>Paid by</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 14 }}>
              {people.map((p) => {
                const on = f.paidBy === p.id;
                return (
                  <TouchableOpacity key={p.id} onPress={() => upd({ paidBy: p.id })} style={{ alignItems: 'center', marginRight: 12, marginBottom: 6 }}>
                    <View style={{ padding: 2, borderRadius: 24, borderWidth: 2.5, borderColor: on ? TEAL : 'transparent' }}>
                      <Av pid={p.id} size={38} />
                    </View>
                    <Text style={{ fontSize: 11, fontWeight: on ? '800' : '600', color: on ? TEAL : colors.muted }}>{p.name.split(' ')[0]}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={{ fontWeight: '800', color: colors.text, marginBottom: 8 }}>Split between</Text>
            <View style={{ flexDirection: 'row', backgroundColor: '#E9EEEB', borderRadius: 14, padding: 3, marginBottom: 8 }}>
              {SPLITS.map((s) => (
                <TouchableOpacity
                  key={s.key}
                  onPress={() => upd({ mode: s.key, parts: Object.fromEntries(people.map((p) => [p.id, s.key === 'exact' ? '' : Number(f.parts[p.id]) > 0 || f.mode === 'exact' ? '1' : '0'])) })}
                  style={{ flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 11, backgroundColor: f.mode === s.key ? TEAL : 'transparent' }}
                >
                  <Text style={{ fontWeight: '800', fontSize: 12, color: f.mode === s.key ? '#fff' : colors.muted }}>{s.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {people.map((p, i) => {
              const v = f.parts[p.id] || '';
              const on = Number(v) > 0;
              return (
                <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: '#EEF1EF' }}>
                  {f.mode === 'equal' ? (
                    <TouchableOpacity onPress={() => upd({ parts: { ...f.parts, [p.id]: on ? '0' : '1' } })} hitSlop={6} style={{ marginRight: 10 }}>
                      <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={TEAL} />
                    </TouchableOpacity>
                  ) : null}
                  <Av pid={p.id} size={28} />
                  <Text style={{ flex: 1, marginLeft: 8, fontWeight: '700', color: colors.text }}>{p.name}</Text>
                  {f.mode === 'equal' ? (
                    <Text style={{ fontWeight: '800', color: on ? colors.text : '#B5BDB9' }}>{preview[p.id] ? money(preview[p.id]) : '—'}</Text>
                  ) : (
                    <>
                      {f.mode === 'shares' && preview[p.id] ? <Text style={{ fontSize: 11, color: colors.muted, marginRight: 8 }}>{money(preview[p.id])}</Text> : null}
                      <TextInput value={v} onChangeText={(t) => upd({ parts: { ...f.parts, [p.id]: t.replace(/[^0-9.]/g, '') } })} keyboardType="decimal-pad" placeholder={f.mode === 'exact' ? '₹' : 'shares'} placeholderTextColor="#9AA39E" style={{ width: 80, borderWidth: 1, borderColor: '#DDE4E0', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, textAlign: 'right', color: colors.text, fontWeight: '700' }} />
                    </>
                  )}
                </View>
              );
            })}
            <View style={{ flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderStyle: 'dashed', borderColor: TEAL, borderRadius: 14, paddingHorizontal: 10, marginTop: 8 }}>
              <Ionicons name="person-add-outline" size={16} color={TEAL} />
              <TextInput value={guest} onChangeText={setGuest} onSubmitEditing={addGuestNow} placeholder="Add a guest to share with" placeholderTextColor="#9AA39E" returnKeyType="done" blurOnSubmit={false} style={{ flex: 1, paddingVertical: 9, marginLeft: 8, color: colors.text }} />
              <TouchableOpacity onPress={addGuestNow} hitSlop={8}>
                <Text style={{ color: TEAL, fontWeight: '800' }}>Add</Text>
              </TouchableOpacity>
            </View>
            {f.mode === 'exact' && Number(f.amount) > 0 ? <Text style={{ marginTop: 6, color: Math.abs(exactLeft) > 0.5 ? '#C0392B' : '#1B7F5A', fontWeight: '700' }}>{Math.abs(exactLeft) > 0.5 ? `${money(Math.abs(exactLeft))} ${exactLeft > 0 ? 'left to give' : 'too much'}` : 'Adds up ✓'}</Text> : null}
          </>
        ) : null}
      </Sheet>
    </View>
  );
}
