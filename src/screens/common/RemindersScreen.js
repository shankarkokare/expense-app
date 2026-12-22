import React, { useState } from 'react';
import { View, Alert, TouchableOpacity } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useReminders, useUsers } from '../../hooks';
import { addReminders, updateReminder, completeReminder, reopenReminder, deleteReminder } from '../../services/db';
import { Screen, Card, Input, Button, Chips, Label, Title, Empty, Loader, Collapsible } from '../../components/ui';
import Select from '../../components/Select';
import DateField from '../../components/DateField';
import { colors } from '../../theme';
import { fmtDate, todayISO, isISODate, diffDays } from '../../utils/format';

export const REPEATS = [
  { key: 'none', label: 'Once' },
  { key: 'daily', label: 'Daily' },
  { key: 'weekly', label: 'Weekly' },
  { key: 'monthly', label: 'Monthly' },
  { key: 'yearly', label: 'Yearly' },
];
const TIMES = ['', '08:00', '10:00', '12:00', '15:00', '18:00', '20:00'];
const timeLabel = (t) => {
  if (!t) return 'Any time';
  const [h, m] = t.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
const blank = () => ({ id: null, title: '', note: '', date: todayISO(), time: '', repeat: 'none', forIds: [] });

// when a reminder is due, in words
export function dueText(r, today = todayISO()) {
  const d = diffDays(today, r.date);
  if (d < 0) return { text: `Overdue by ${-d} day${d === -1 ? '' : 's'}`, color: colors.danger };
  if (d === 0) return { text: `Today${r.time ? ' · ' + timeLabel(r.time) : ''}`, color: '#F57C00' };
  if (d === 1) return { text: `Tomorrow${r.time ? ' · ' + timeLabel(r.time) : ''}`, color: colors.info };
  return { text: `${fmtDate(r.date)}${r.time ? ' · ' + timeLabel(r.time) : ''}`, color: colors.muted };
}

export function ReminderCard({ r, profile, onDone, onEdit }) {
  const due = dueText(r);
  const forOther = r.forUid !== profile.id;
  const fromOther = r.createdBy !== profile.id;
  const canDelete = profile.role === 'admin' || r.createdBy === profile.id;
  const done = r.status === 'done';
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', borderLeftWidth: 5, borderLeftColor: done ? colors.border : due.color }}>
      <TouchableOpacity
        onPress={() => (done ? reopenReminder(r) : completeReminder(r, profile).then(onDone)).catch((e) => Alert.alert('Error', e.message))}
        hitSlop={10}
        style={{ marginRight: 12 }}
      >
        <Ionicons name={done ? 'checkmark-circle' : 'ellipse-outline'} size={30} color={done ? colors.primary : due.color} />
      </TouchableOpacity>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 16, fontWeight: '700', color: done ? colors.muted : colors.text, textDecorationLine: done ? 'line-through' : 'none' }}>{r.title}</Text>
        <Text style={{ color: done ? colors.muted : due.color, fontWeight: '600', fontSize: 13, marginTop: 2 }}>
          {done ? `Done · ${fmtDate(r.doneAt)}` : due.text}
          {r.repeat && r.repeat !== 'none' ? `  ·  ↻ ${(REPEATS.find((x) => x.key === r.repeat) || {}).label}` : ''}
        </Text>
        {r.note ? <Text style={{ color: colors.text, fontSize: 13, marginTop: 4 }}>{r.note}</Text> : null}
        {forOther || fromOther ? (
          <Text style={{ color: colors.muted, fontSize: 12, marginTop: 4 }}>
            {forOther ? `For ${r.forName}` : ''}
            {forOther && fromOther ? ' · ' : ''}
            {fromOther ? `From ${r.createdByName}` : ''}
          </Text>
        ) : null}
      </View>
      {onEdit && r.createdBy === profile.id ? (
        <TouchableOpacity hitSlop={10} onPress={() => onEdit(r)} style={{ marginRight: 12 }} accessibilityLabel="Edit reminder">
          <Ionicons name="create-outline" size={18} color={colors.primary} />
        </TouchableOpacity>
      ) : null}
      {canDelete ? (
        <TouchableOpacity
          hitSlop={10}
          onPress={() =>
            Alert.alert('Delete this reminder?', r.title, [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Delete', style: 'destructive', onPress: () => deleteReminder(r.id).catch((e) => Alert.alert('Error', e.message)) },
            ])
          }
        >
          <Ionicons name="trash-outline" size={18} color={colors.danger} />
        </TouchableOpacity>
      ) : null}
    </Card>
  );
}

export default function RemindersScreen() {
  const { profile } = useAuth();
  const isAdmin = profile.role === 'admin';
  const isSup = profile.role === 'supervisor';
  const reminders = useReminders(profile);
  const users = useUsers(isAdmin);
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState(blank());
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState('mine');
  if (!reminders || (isAdmin && !users)) return <Loader />;

  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v }));
  // who a reminder can be for: admin → anyone; supervisor → themselves + their users; user → themselves
  const people = isAdmin
    ? users.filter((u) => u.status === 'approved').map((u) => ({ id: u.id, name: u.name, role: u.role }))
    : isSup
    ? [{ id: profile.id, name: profile.name, role: 'supervisor' }, ...(profile.managedUsers || []).map((id) => ({ id, name: profile.managedUserNames?.[id] || 'User', role: 'user' }))]
    : [{ id: profile.id, name: profile.name, role: profile.role }];
  const canChoose = people.length > 1;

  const today = todayISO();
  const scope = reminders.filter((r) => (view === 'mine' ? r.forUid === profile.id : r.forUid !== profile.id));
  const open = scope.filter((r) => r.status !== 'done').sort((a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99')));
  const overdue = open.filter((r) => r.date < today);
  const todayList = open.filter((r) => r.date === today);
  const upcoming = open.filter((r) => r.date > today);
  const done = scope.filter((r) => r.status === 'done').sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, 30);
  const givenByMe = reminders.some((r) => r.forUid !== profile.id);

  const save = async () => {
    if (!f.title.trim()) return Alert.alert('Reminder', 'What should it remind about?');
    if (!isISODate(f.date)) return Alert.alert('Date', 'Choose the date.');
    setBusy(true);
    try {
      if (f.id) {
        await updateReminder(profile, f.orig, f);
      } else {
        const ids = f.forIds.length ? f.forIds : [profile.id];
        const chosen = ids.map((id) => people.find((p) => p.id === id) || { id: profile.id, name: profile.name });
        await addReminders(profile, f, chosen);
        const others = chosen.filter((p) => p.id !== profile.id);
        if (others.length) Alert.alert('Reminder set', `${others.map((p) => p.name).join(', ')} will see it in their reminders.`);
      }
      setF(blank());
      setAdding(false);
    } catch (e) {
      Alert.alert('Error', e.message);
    } finally {
      setBusy(false);
    }
  };
  const edit = (r) => {
    setF({ id: r.id, orig: r, title: r.title, note: r.note || '', date: r.date, time: r.time || '', repeat: r.repeat || 'none', forIds: [r.forUid] });
    setAdding(true);
  };
  const toggleFor = (id) => setF((s) => ({ ...s, forIds: s.forIds.includes(id) ? s.forIds.filter((x) => x !== id) : [...s.forIds, id] }));

  const section = (title, list, color, icon) =>
    list.length ? (
      <View key={title} style={{ marginBottom: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8, marginTop: 6 }}>
          <Ionicons name={icon} size={18} color={color} style={{ marginRight: 6 }} />
          <Text style={{ fontWeight: '800', color, fontSize: 15 }}>
            {title} ({list.length})
          </Text>
        </View>
        {list.map((r) => (
          <ReminderCard key={r.id} r={r} profile={profile} onEdit={edit} />
        ))}
      </View>
    ) : null;

  return (
    <Screen>
      {/* hero */}
      <View style={{ backgroundColor: '#5E35B1', borderRadius: 24, padding: 18, marginBottom: 14, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', right: -30, top: -40, width: 150, height: 150, borderRadius: 75, backgroundColor: 'rgba(255,255,255,0.10)' }} />
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
            <Ionicons name="alarm" size={26} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800' }}>
              {todayList.length + overdue.length ? `${todayList.length + overdue.length} due now` : 'All caught up'}
            </Text>
            <Text style={{ color: 'rgba(255,255,255,0.8)' }}>
              {overdue.length ? `${overdue.length} overdue · ` : ''}
              {upcoming.length} upcoming
            </Text>
          </View>
        </View>
      </View>

      {givenByMe || canChoose ? (
        <Chips
          options={[
            { key: 'mine', label: 'My reminders', icon: 'person-outline' },
            { key: 'others', label: 'Set for others', icon: 'people-outline' },
          ]}
          value={view}
          onChange={setView}
          scroll={false}
        />
      ) : null}

      {adding ? (
        <Card style={{ padding: 18 }}>
          <Title style={{ marginTop: 0 }}>{f.id ? 'Edit reminder' : 'New reminder'}</Title>
          <Input label="Remind about *" value={f.title} onChangeText={set('title')} placeholder="e.g. Pay electricity bill, Call vendor" />
          {canChoose && !f.id ? (
            <>
              <Label>For (tap one or more)</Label>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 }}>
                {people.map((p) => {
                  const on = f.forIds.includes(p.id);
                  return (
                    <TouchableOpacity
                      key={p.id}
                      onPress={() => toggleFor(p.id)}
                      activeOpacity={0.8}
                      style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, marginRight: 8, marginBottom: 8, backgroundColor: on ? '#5E35B1' : '#fff', borderWidth: 1.5, borderColor: on ? '#5E35B1' : '#E3E8E5' }}
                    >
                      <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={16} color={on ? '#fff' : colors.muted} style={{ marginRight: 6 }} />
                      <Text style={{ color: on ? '#fff' : colors.text, fontWeight: '600' }}>{p.id === profile.id ? 'Me' : p.name}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          ) : f.id && f.orig && f.orig.forUid !== profile.id ? (
            <Text style={{ color: colors.muted, marginBottom: 10 }}>For {f.orig.forName}{f.orig.groupId ? ' and others (all copies change)' : ''}</Text>
          ) : null}
          <DateField label="Date" value={f.date} onChange={set('date')} />
          <Label>Time</Label>
          <Chips options={TIMES.map((t) => ({ key: t, label: timeLabel(t) }))} value={f.time} onChange={set('time')} />
          <Label>Repeat</Label>
          <Chips options={REPEATS} value={f.repeat} onChange={set('repeat')} scroll={false} />
          <Input label="Note" value={f.note} onChangeText={set('note')} placeholder="optional" multiline />
          <View style={{ flexDirection: 'row' }}>
            <Button title={f.id ? 'Save changes' : 'Save Reminder'} icon="checkmark" loading={busy} onPress={save} style={{ flex: 1, marginRight: 8 }} />
            <Button title="Cancel" variant="outline" onPress={() => { setAdding(false); setF(blank()); }} style={{ flex: 1 }} />
          </View>
        </Card>
      ) : (
        <Button title="Add Reminder" icon="add" onPress={() => { setF({ ...blank(), forIds: [profile.id] }); setAdding(true); }} style={{ marginBottom: 14 }} />
      )}

      {!open.length && !done.length ? (
        <Empty icon="alarm-outline" text={view === 'mine' ? 'No reminders yet.' : 'You have not set reminders for anyone yet.'} />
      ) : null}
      {section('Overdue', overdue, colors.danger, 'alert-circle')}
      {section('Today', todayList, '#F57C00', 'today')}
      {section('Upcoming', upcoming, colors.info, 'calendar')}
      {done.length ? (
        <Collapsible title="Done" icon="checkmark-done-outline" count={done.length}>
          {done.map((r) => (
            <ReminderCard key={r.id} r={r} profile={profile} onEdit={edit} />
          ))}
        </Collapsible>
      ) : null}
    </Screen>
  );
}
