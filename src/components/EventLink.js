import React, { useState } from 'react';
import { Alert } from 'react-native';
import { Text } from '../i18n/Text';
import { useEvents } from '../hooks';
import { setExpenseEvent } from '../services/db';
import { Card, Chips, Title } from './ui';
import { colors } from '../theme';

// Admin: attach an existing expense to an event (or remove it)
export default function EventLink({ expense: e, admin }) {
  const events = useEvents(admin);
  const [busy, setBusy] = useState(false);
  if (!events || !events.length) return null;

  const options = [{ key: '__none', label: 'No event' }, ...events.map((ev) => ({ key: ev.id, label: ev.name, icon: 'calendar-outline' }))];
  const change = async (k) => {
    if (busy || k === (e.eventId || '__none')) return;
    setBusy(true);
    try {
      await setExpenseEvent(e.id, admin, k === '__none' ? null : events.find((ev) => ev.id === k));
    } catch (err) {
      Alert.alert('Error', err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Title style={{ marginTop: 0 }}>Event</Title>
      <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 8 }}>Attach this expense to an event, e.g. a marriage, function or trip.</Text>
      <Chips options={options} value={e.eventId || '__none'} onChange={change} scroll={false} />
    </Card>
  );
}
