import React, { useState } from 'react';
import { View, Alert } from 'react-native';
import { Text } from '../../i18n/Text';
import { useAuth } from '../../context/AuthContext';
import { useUsers } from '../../hooks';
import { createEvent, updateEvent } from '../../services/db';
import DateField from '../../components/DateField';
import { Screen, Card, Input, Button, Chips, Label, Loader } from '../../components/ui';
import { colors, EVENT_TYPES } from '../../theme';
import { todayISO, isISODate, diffDays } from '../../utils/format';

// Admin: create / edit any event. Supervisor: create events (and edit their own) for the users the admin assigned to them.
export default function EventForm({ route, navigation }) {
  const { profile } = useAuth();
  const isAdmin = profile.role === 'admin';
  const allUsers = useUsers(isAdmin);
  // Supervisors can't see the user list: they choose from the users the admin granted to them
  const users = isAdmin
    ? allUsers
    : [{ id: profile.id, name: profile.name, role: 'supervisor', status: 'approved' }, ...(profile.managedUsers || []).map((id) => ({ id, name: profile.managedUserNames?.[id] || 'User', role: 'user', status: 'approved' }))];
  const existing = route.params?.event;
  const [f, setF] = useState({
    name: existing?.name || '',
    type: existing?.type || 'marriage',
    startDate: existing?.startDate || todayISO(),
    endDate: existing?.endDate || '',
    location: existing?.location || '',
    budget: existing?.budget ? String(existing.budget) : '',
    description: existing?.description || '',
    members: existing?.members || [],
    expenseViewers: existing?.expenseViewers || [],
    status: existing?.status || 'active',
    memberNames: existing?.memberNames || {},
  });
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v }));
  if (!users) return <Loader />;

  const people = users.filter((u) => u.role !== 'admin' && u.status === 'approved' && (isAdmin || u.id !== profile.id));
  const supervisors = people.filter((u) => u.role === 'supervisor');
  const normalUsers = people.filter((u) => u.role === 'user');

  const save = async () => {
    if (!f.name.trim()) return Alert.alert('Name', 'Enter the event name.');
    if (!isISODate(f.startDate)) return Alert.alert('Start date', 'Enter a valid date (YYYY-MM-DD).');
    if (f.endDate && (!isISODate(f.endDate) || diffDays(f.startDate, f.endDate) < 0))
      return Alert.alert('End date', 'End date must be on or after the start date, or leave it blank.');
    if (f.budget && !(Number(f.budget) > 0)) return Alert.alert('Budget', 'Enter a valid budget or leave it blank.');
    setBusy(true);
    try {
      if (existing) await updateEvent(existing.id, isAdmin ? f : { ...f, members: [...new Set([profile.id, ...f.members])] }, users, existing);
      else await createEvent(profile, f, users);
      navigation.goBack();
    } catch (e) {
      Alert.alert('Error', e.message);
      setBusy(false);
    }
  };

  const memberChips = (list) => list.map((u) => ({ key: u.id, label: u.name, icon: u.role === 'supervisor' ? 'briefcase-outline' : 'person-outline' }));

  return (
    <Screen narrow>
      <Card style={{ padding: 18 }}>
        <Label>Event type</Label>
        <Chips options={EVENT_TYPES} value={f.type} onChange={set('type')} scroll={false} />
        <Input
          label="Event name *"
          value={f.name}
          onChangeText={set('name')}
          placeholder={{ marriage: "e.g. Priya's Wedding", function: 'e.g. House Warming', trip: 'e.g. Goa Trip 2026', other: 'e.g. Temple Festival' }[f.type]}
        />
        <DateField label="Start date *" value={f.startDate} onChange={set('startDate')} />
        <DateField label="End date (optional)" value={f.endDate} onChange={set('endDate')} optional placeholder="Same day" minimumDate={f.startDate} />
        <Input label="Location" value={f.location} onChangeText={set('location')} />
        <Input label="Budget (₹, optional)" value={f.budget} onChangeText={set('budget')} keyboardType="decimal-pad" />
        <Input label="Description" value={f.description} onChangeText={set('description')} multiline />
      </Card>

      <Card style={{ padding: 18 }}>
        <Text style={{ fontWeight: '700', color: colors.text, marginBottom: 4 }}>Access</Text>
        <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 12 }}>
          {isAdmin
            ? 'Only the people selected here can see this event and add expenses to it. You (admin) always have access.'
            : 'You always have access and see every expense of this event. Add the users who can also add expenses to it. The admin always has access.'}
        </Text>
        {isAdmin ? <Label>Supervisors</Label> : null}
        {!isAdmin ? null : supervisors.length ? (
          <Chips options={memberChips(supervisors)} value={f.members} onChange={set('members')} multi scroll={false} />
        ) : (
          <Text style={{ color: colors.muted, marginBottom: 10 }}>No active supervisors.</Text>
        )}
        <Label>Users</Label>
        {normalUsers.length ? (
          <Chips options={memberChips(normalUsers)} value={f.members} onChange={set('members')} multi scroll={false} />
        ) : (
          <Text style={{ color: colors.muted, marginBottom: 10 }}>{isAdmin ? 'No active users.' : 'The admin has not assigned any users to you yet.'}</Text>
        )}
        <View style={{ flexDirection: 'row', marginBottom: 12 }}>
          <Button small variant="light" title="Select all" onPress={() => set('members')(people.map((u) => u.id))} style={{ marginRight: 8 }} />
          <Button small variant="light" title="Clear" onPress={() => setF((s) => ({ ...s, members: [], expenseViewers: isAdmin ? [] : s.expenseViewers }))} />
        </View>

        {isAdmin ? (
        <View style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 14, marginTop: 4, marginBottom: 6 }}>
          <Text style={{ fontWeight: '700', color: colors.text, marginBottom: 4 }}>Can see all expenses of this event</Text>
          <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 12 }}>
            By default members see only the expenses they added. Members picked here see every expense and the budget summary.
          </Text>
          {f.members.length ? (
            <>
              <Chips
                options={people.filter((u) => f.members.includes(u.id)).map((u) => ({ key: u.id, label: u.name, icon: 'eye-outline' }))}
                value={f.expenseViewers.filter((id) => f.members.includes(id))}
                onChange={set('expenseViewers')}
                multi
                scroll={false}
              />
              <View style={{ flexDirection: 'row', marginBottom: 6 }}>
                <Button small variant="light" title="All members" onPress={() => set('expenseViewers')([...f.members])} style={{ marginRight: 8 }} />
                <Button small variant="light" title="None" onPress={() => set('expenseViewers')([])} />
              </View>
            </>
          ) : (
            <Text style={{ color: colors.muted, marginBottom: 6 }}>Give people access above first.</Text>
          )}
        </View>
        ) : null}
        <Button title={existing ? 'Save Changes' : 'Create Event'} icon="checkmark" loading={busy} onPress={save} />
      </Card>
    </Screen>
  );
}
