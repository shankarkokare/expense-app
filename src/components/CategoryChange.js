import React, { useState } from 'react';
import { View, Alert } from 'react-native';
import { Text } from '../i18n/Text';
import { useEvents } from '../hooks';
import { changeExpenseCategory, isDuplicateError } from '../services/db';
import ExpenseTypeFields, { useTypeLists, typeFieldsError, clearTypeFields } from './ExpenseTypeFields';
import Select from './Select';
import { Card, Title, Chips, Label, Button, styles as ui } from './ui';
import { colors, CATEGORIES } from '../theme';
import { catLabel } from '../utils/format';

// Admin: change the expense type of any expense, and its "expense for" / child / person
export default function CategoryChange({ expense: e, admin }) {
  const lists = useTypeLists();
  const events = useEvents(admin);
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);

  const start = () =>
    setF({
      category: e.category,
      subType: e.subType || ((lists.expenseItems[e.category] || []).length ? '__other' : null),
      subTypeLabel: e.subTypeLabel || null,
      childId: e.childId || null,
      childName: e.childName || '',
      personId: e.personId || null,
      personName: e.personName || '',
      fertilizerId: e.fertilizerId || null,
      fertilizerName: e.fertilizerName || null,
      event: e.eventId ? { id: e.eventId, name: e.eventName, expenseViewers: e.eventViewers || [] } : null,
    });

  if (!f) {
    return (
      <Card>
        <View style={[ui.row, { justifyContent: 'space-between' }]}>
          <View style={{ flex: 1, marginRight: 8 }}>
            <Text style={{ color: colors.muted, fontSize: 12 }}>Expense type</Text>
            <Text style={{ color: colors.text, fontWeight: '600' }}>
              {catLabel(e)}
              {e.childName ? ` · ${e.childName}` : ''}
              {e.personName ? ` · ${e.personName}` : ''}
            </Text>
          </View>
          <Button small variant="light" icon="swap-horizontal-outline" title="Change" onPress={start} />
        </View>
      </Card>
    );
  }

  const openEvents = (events || []).filter((x) => x.status === 'active' || x.id === e.eventId);
  const changeCat = (c) => setF((s) => ({ ...s, ...clearTypeFields, category: c, event: c === 'event' ? s.event : null }));

  const save = async () => {
    if (f.category === 'event' && !f.event) return Alert.alert('Event', 'Choose the event.');
    const err = typeFieldsError(f, lists);
    if (err) return Alert.alert('Missing detail', err);
    setBusy(true);
    try {
      await changeExpenseCategory(e, admin, { ...f, subType: f.subType === '__other' ? null : f.subType });
      setF(null);
    } catch (x) {
      Alert.alert(isDuplicateError(x) ? 'Expense already exists' : 'Error', x.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ padding: 18 }}>
      <Title style={{ marginTop: 0 }}>Change expense type</Title>
      <Label>Expense type</Label>
      <Chips options={CATEGORIES} value={f.category} onChange={changeCat} scroll={false} />
      {f.category === 'event' ? (
        <Select
          label="Event *"
          value={f.event ? f.event.id : null}
          options={openEvents.map((x) => ({ key: x.id, label: x.name, icon: 'calendar-outline' }))}
          onChange={(k) => setF((s) => ({ ...s, event: openEvents.find((x) => x.id === k) }))}
          placeholder="Select event"
          emptyText="No active events."
        />
      ) : null}
      <ExpenseTypeFields f={f} setF={setF} />
      {e.category === 'farm' && f.category !== 'farm' && e.cropName ? (
        <Text style={{ color: colors.warning, fontSize: 13, marginBottom: 10 }}>The link to {e.cropName} is removed when it is no longer a farm expense.</Text>
      ) : null}
      <View style={ui.row}>
        <Button title="Save" icon="checkmark" loading={busy} onPress={save} style={{ flex: 1, marginRight: 8 }} />
        <Button title="Cancel" variant="outline" onPress={() => setF(null)} style={{ flex: 1 }} />
      </View>
    </Card>
  );
}
