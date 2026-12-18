import React, { useState } from 'react';
import { View, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useEvents, useExpenses } from '../../hooks';
import { Screen, Grid, Card, Chips, Button, Badge, Empty, Loader, styles as ui } from '../../components/ui';
import { colors, EVENT_TYPES, EVENT_STATUS } from '../../theme';
import { money, fmtDate, spentAmount } from '../../utils/format';

const FILTERS = [
  { key: 'active', label: 'Active' },
  { key: 'completed', label: 'Completed' },
  { key: 'all', label: 'All' },
];
const COUNTED = ['approved', 'processing', 'partial', 'processed', 'settled', 'paid'];
export const eventType = (key) => EVENT_TYPES.find((t) => t.key === key) || EVENT_TYPES[3];

export function EventCard({ ev, spent, onPress, isAdmin }) {
  const t = eventType(ev.type);
  const pct = ev.budget ? Math.min(1, spent / ev.budget) : 0;
  const over = ev.budget && spent > ev.budget;
  return (
    <Card onPress={onPress}>
      <View style={[ui.row, { justifyContent: 'space-between', marginBottom: 4 }]}>
        <View style={[ui.row, { flex: 1, marginRight: 8 }]}>
          <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: t.color + '1A', alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
            <Ionicons name={t.icon} size={20} color={t.color} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }} numberOfLines={1}>{ev.name}</Text>
            <Text style={{ fontSize: 12, color: colors.muted }}>
              {t.label} · {fmtDate(ev.startDate)}
              {ev.endDate && ev.endDate !== ev.startDate ? ` – ${fmtDate(ev.endDate)}` : ''}
            </Text>
          </View>
        </View>
        <Badge meta={EVENT_STATUS[ev.status]} />
      </View>
      {ev.location ? <Text style={{ color: colors.muted, fontSize: 13 }}>📍 {ev.location}</Text> : null}
      {isAdmin ? (
        <>
          <View style={[ui.row, { justifyContent: 'space-between', marginTop: 8 }]}>
            <Text style={{ color: colors.text, fontWeight: '600' }}>Spent {money(spent)}</Text>
            {ev.budget ? <Text style={{ color: over ? colors.danger : colors.muted }}>of {money(ev.budget)}</Text> : null}
          </View>
          {ev.budget ? (
            <View style={{ height: 6, backgroundColor: colors.border, borderRadius: 3, marginTop: 6 }}>
              <View style={{ height: 6, width: `${pct * 100}%`, backgroundColor: over ? colors.danger : t.color, borderRadius: 3 }} />
            </View>
          ) : null}
        </>
      ) : null}
      <Text style={{ color: colors.muted, fontSize: 12, marginTop: 8 }}>
        <Ionicons name="people-outline" size={12} /> {(ev.members || []).length} member{(ev.members || []).length === 1 ? '' : 's'} with access
      </Text>
    </Card>
  );
}

export default function EventsScreen({ navigation }) {
  const { profile } = useAuth();
  const events = useEvents(profile);
  const expenses = useExpenses(profile);
  const isAdmin = profile.role === 'admin';
  const [filter, setFilter] = useState('active');
  if (!events || !expenses) return <Loader />;

  const spentFor = (id) => expenses.filter((e) => e.eventId === id && COUNTED.includes(e.status)).reduce((s, e) => s + spentAmount(e), 0);
  const list = events.filter((e) => filter === 'all' || e.status === filter);

  return (
    <Screen>
      {isAdmin || profile.role === 'supervisor' ? <Button title="Create Event" icon="add" onPress={() => navigation.navigate('EventForm')} style={{ marginBottom: 14 }} /> : null}
      {!isAdmin ? (
        <Text style={{ color: colors.muted, marginBottom: 10 }}>{profile.role === 'supervisor' ? 'Events you created or were given access to. Open one to add expenses.' : 'Events the admin has given you access to. Open one to add expenses.'}</Text>
      ) : null}
      <Chips options={FILTERS} value={filter} onChange={setFilter} />
      {list.length === 0 ? (
        <Empty icon="calendar-outline" text={isAdmin ? 'No events yet. Create one for a marriage, function or trip.' : 'No events shared with you.'} />
      ) : (
        <Grid
          items={list}
          keyExtractor={(e) => e.id}
          renderItem={(ev) => <EventCard ev={ev} spent={spentFor(ev.id)} isAdmin={isAdmin} onPress={() => navigation.navigate('EventDetail', { id: ev.id })} />}
        />
      )}
    </Screen>
  );
}
