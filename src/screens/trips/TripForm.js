import React, { useState } from 'react';
import { View, TouchableOpacity, Alert } from 'react-native';
import { Text, TextInput } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useDirectory } from '../../hooks';
import { saveTrip, newId } from '../../services/plan';
import { Screen, Input, Button } from '../../components/ui';
import DateField from '../../components/DateField';
import Sheet from '../../components/Sheet';
import { colors } from '../../theme';
import { TEAL, TRIP_TYPES, AV, initials } from './tripShared';

// New / edit trip: name, place, dates, type, people (app users, or just a typed name for guests)
export default function TripForm({ navigation, route }) {
  const { profile } = useAuth();
  const edit = route.params?.trip || null;
  const dir = useDirectory() || {};
  const [f, setF] = useState(
    edit
      ? { name: edit.name, place: edit.place || '', startDate: edit.startDate || '', endDate: edit.endDate || '', type: edit.type, budget: edit.budget ? String(edit.budget) : '', people: edit.people }
      : { name: '', place: '', startDate: '', endDate: '', type: 'Family', budget: '', people: [{ id: newId(), name: profile.name, uid: profile.id }] }
  );
  const [guest, setGuest] = useState('');
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v }));
  const addGuest = () => {
    const n = guest.trim();
    if (!n) return;
    setF((s) => ({ ...s, people: [...s.people, { id: newId(), name: n, uid: null }] }));
    setGuest('');
  };
  const toggleUser = (uid, name) =>
    setF((s) => (s.people.some((p) => p.uid === uid) ? { ...s, people: s.people.filter((p) => p.uid !== uid) } : { ...s, people: [...s.people, { id: newId(), name, uid }] }));
  const remove = (p) => {
    if (p.uid === profile.id && !edit) return;
    setF((s) => ({ ...s, people: s.people.filter((x) => x.id !== p.id) }));
  };
  const save = async () => {
    if (!f.name.trim()) return Alert.alert('Trip name', 'Give the trip a name.');
    if (f.people.length < 1) return Alert.alert('People', 'Add at least one person.');
    setBusy(true);
    try {
      await saveTrip(edit ? edit.id : null, profile, { name: f.name.trim(), place: f.place.trim(), startDate: f.startDate || null, endDate: f.endDate || null, type: f.type, budget: Number(f.budget) || null, people: f.people, keepMembers: edit ? edit.members : [] });
      navigation.goBack();
    } catch (e) {
      Alert.alert('Could not save', e.message);
    } finally {
      setBusy(false);
    }
  };
  const users = Object.entries(dir).filter(([uid]) => uid !== profile.id);
  return (
    <Screen footer={<Button title={edit ? 'Save trip' : 'Create trip'} loading={busy} onPress={save} />}>
      <Input label="Trip name" value={f.name} onChangeText={set('name')} placeholder="e.g. Goa holiday" />
      <Input label="Where" value={f.place} onChangeText={set('place')} placeholder="e.g. Goa" />
      <View style={{ flexDirection: 'row' }}>
        <View style={{ flex: 1, marginRight: 8 }}>
          <DateField label="From" value={f.startDate} onChange={set('startDate')} optional />
        </View>
        <View style={{ flex: 1 }}>
          <DateField label="To" value={f.endDate} onChange={set('endDate')} optional />
        </View>
      </View>
      <Text style={{ fontWeight: '800', color: colors.text, marginBottom: 8 }}>Type</Text>
      <View style={{ flexDirection: 'row', marginBottom: 16 }}>
        {TRIP_TYPES.map((t, i) => {
          const on = f.type === t.key;
          return (
            <TouchableOpacity key={t.key} onPress={() => set('type')(t.key)} style={{ flex: 1, alignItems: 'center', paddingVertical: 14, borderRadius: 18, marginRight: i < 2 ? 8 : 0, backgroundColor: on ? t.color + '14' : '#fff', borderWidth: 2, borderColor: on ? t.color : 'transparent' }}>
              <View style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: t.color, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={t.icon} size={19} color="#fff" />
              </View>
              <Text style={{ fontWeight: '800', color: colors.text, marginTop: 6 }}>{t.key}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <Input label="Budget (₹, optional)" value={f.budget} onChangeText={set('budget')} keyboardType="decimal-pad" />
      <Text style={{ fontWeight: '800', color: colors.text, marginBottom: 8 }}>People on the trip · {f.people.length}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 }}>
        {f.people.map((p, i) => (
          <TouchableOpacity key={p.id} onLongPress={() => remove(p)} onPress={() => remove(p)} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 16, paddingLeft: 4, paddingRight: 10, paddingVertical: 4, marginRight: 6, marginBottom: 6 }}>
            <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: AV[i % AV.length], alignItems: 'center', justifyContent: 'center', marginRight: 6 }}>
              <Text style={{ color: '#fff', fontSize: 10, fontWeight: '800' }}>{initials(p.name)}</Text>
            </View>
            <Text style={{ fontWeight: '700', color: colors.text }}>{p.name}</Text>
            {p.uid ? null : <Text style={{ fontSize: 10, color: colors.muted, marginLeft: 6 }}>guest</Text>}
            {p.uid === profile.id && !edit ? null : <Ionicons name="close" size={14} color={colors.muted} style={{ marginLeft: 6 }} />}
          </TouchableOpacity>
        ))}
      </View>
      <View style={{ flexDirection: 'row', marginBottom: 6 }}>
        <TouchableOpacity onPress={() => setPick(true)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderStyle: 'dashed', borderColor: TEAL, borderRadius: 14, padding: 10, marginRight: 8 }}>
          <Ionicons name="people-outline" size={16} color={TEAL} />
          <Text style={{ color: TEAL, fontWeight: '700', marginLeft: 6 }}>App user</Text>
        </TouchableOpacity>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderStyle: 'dashed', borderColor: TEAL, borderRadius: 14, paddingHorizontal: 8 }}>
          <TextInput value={guest} onChangeText={setGuest} onSubmitEditing={addGuest} placeholder="Type a name" returnKeyType="done" blurOnSubmit={false} style={{ flex: 1, paddingVertical: 8, color: colors.text }} />
          <TouchableOpacity onPress={addGuest} hitSlop={8}>
            <Ionicons name="add-circle" size={22} color={TEAL} />
          </TouchableOpacity>
        </View>
      </View>
      <Text style={{ fontSize: 11, color: colors.muted, marginBottom: 16 }}>Guests don't need the app — they're just names for splitting. App users you add can see this trip and add expenses.</Text>

      <Sheet visible={pick} onClose={() => setPick(false)} title="Add app users" footer={<Button title="Done" onPress={() => setPick(false)} />}>
        {users.length ? null : <Text style={{ color: colors.muted }}>No other app users found yet.</Text>}
        {users.map(([uid, name]) => {
          const on = f.people.some((p) => p.uid === uid);
          return (
            <TouchableOpacity key={uid} onPress={() => toggleUser(uid, name)} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderTopWidth: 1, borderTopColor: '#EEF1EF' }}>
              <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={TEAL} />
              <Text style={{ marginLeft: 10, fontWeight: '700', color: colors.text }}>{name}</Text>
            </TouchableOpacity>
          );
        })}
      </Sheet>
    </Screen>
  );
}
