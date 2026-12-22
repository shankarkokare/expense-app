import React, { useState } from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Text } from '../../i18n/Text';
import Fab from '../../components/Fab';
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
const COUNTED = ['approved', 'processing', 'partial', 'review', 'processed', 'settled', 'paid'];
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

const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const daysTo = (iso) => {
  if (!iso) return null;
  const d = new Date(iso + 'T00:00:00');
  const t = new Date();
  t.setHours(0, 0, 0, 0);
  return Math.round((d - t) / 86400000);
};
const short = (n) => (n >= 100000 ? `₹${Math.round(n / 10000) / 10}L`.replace('.0L', 'L') : n >= 1000 ? `₹${Math.round(n / 1000)}K` : money(n));

// One event on the timeline: date bubble on the left, card on the right
function TimelineItem({ ev, spent, last, onPress, showMoney }) {
  const t = eventType(ev.type);
  const active = ev.status === 'active';
  const [y, m, d] = (ev.startDate || '').split('-');
  const dd = daysTo(ev.startDate);
  const rel = dd == null ? '' : dd > 1 ? `in ${dd} days` : dd === 1 ? 'tomorrow' : dd === 0 ? 'today' : 'ongoing';
  const over = ev.budget && spent > ev.budget;
  const pct = ev.budget ? Math.min(1, spent / ev.budget) : 0;
  return (
    <View style={{ flexDirection: 'row' }}>
      <View style={{ alignItems: 'center', marginRight: 16 }}>
        <View
          style={{
            width: 50,
            height: 54,
            borderRadius: 18,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: active ? t.color : '#fff',
            borderWidth: active ? 0 : 1.5,
            borderColor: '#E3E8E5',
            ...(active ? { shadowColor: t.color, shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 4 } : {}),
          }}
        >
          <Text style={{ fontSize: 10, fontWeight: '800', color: active ? 'rgba(255,255,255,0.9)' : '#9AA39F' }}>{m ? MON[Number(m) - 1] : ''}</Text>
          <Text style={{ fontSize: 20, fontWeight: '800', color: active ? '#fff' : '#9AA39F', lineHeight: 22 }}>{d ? Number(d) : '—'}</Text>
        </View>
        {!last ? <View style={{ flex: 1, width: 2, backgroundColor: '#DDE4E0', marginVertical: 8, borderRadius: 1 }} /> : null}
      </View>
      {active ? (
        <Card onPress={onPress} style={{ flex: 1, marginBottom: 26, borderRadius: 24, padding: 18, overflow: 'hidden' }}>
          <View style={{ position: 'absolute', right: -24, top: -24, width: 90, height: 90, borderRadius: 45, backgroundColor: t.color + '10' }} />
          <View style={ui.row}>
            <View style={{ width: 34, height: 34, borderRadius: 12, backgroundColor: t.color + '16', alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
              <Ionicons name={t.icon} size={17} color={t.color} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }} numberOfLines={2}>
                {ev.name}
              </Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>{t.label}</Text>
            </View>
            {rel ? (
              <View style={{ backgroundColor: t.color, borderRadius: 10, paddingHorizontal: 9, paddingVertical: 4 }}>
                <Text style={{ color: '#fff', fontWeight: '800', fontSize: 11 }}>{rel}</Text>
              </View>
            ) : null}
          </View>
          {showMoney ? (
            <>
              <View style={[ui.row, { justifyContent: 'space-between', alignItems: 'baseline', marginTop: 16 }]}>
                <Text style={{ fontSize: 22, fontWeight: '800', color: over ? colors.danger : colors.text }}>{money(spent)}</Text>
                {ev.budget ? <Text style={{ fontSize: 12, color: colors.muted }}>{Math.round((spent / ev.budget) * 100)}% of {short(ev.budget)}</Text> : null}
              </View>
              {ev.budget ? (
                <View style={{ height: 8, backgroundColor: '#F0F3F1', borderRadius: 4, marginTop: 8, overflow: 'hidden' }}>
                  <View style={{ height: 8, width: `${pct * 100}%`, backgroundColor: over ? colors.danger : t.color, borderRadius: 4 }} />
                </View>
              ) : null}
            </>
          ) : null}
        </Card>
      ) : (
        <TouchableOpacity onPress={onPress} activeOpacity={0.7} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', paddingVertical: 14, marginBottom: last ? 0 : 18 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 15, fontWeight: '700', color: '#5B6660' }}>{ev.name}</Text>
            <Text style={{ fontSize: 12, color: '#9AA39F' }}>{t.label} · completed ✓</Text>
          </View>
          {showMoney ? (
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ fontSize: 15, fontWeight: '800', color: over ? colors.danger : '#5B6660' }}>{money(spent)}</Text>
              {over ? <Text style={{ fontSize: 11, fontWeight: '700', color: colors.danger }}>over budget</Text> : null}
            </View>
          ) : null}
        </TouchableOpacity>
      )}
    </View>
  );
}

export default function EventsScreen({ navigation }) {
  const { profile } = useAuth();
  const events = useEvents(profile);
  const expenses = useExpenses(profile);
  const isAdmin = profile.role === 'admin';
  const [filter, setFilter] = useState('all');
  if (!events || !expenses) return <Loader />;

  const spentFor = (id) => expenses.filter((e) => e.eventId === id && COUNTED.includes(e.status)).reduce((s, e) => s + spentAmount(e), 0);
  // active first (soonest first), then completed (latest first)
  const list = events
    .filter((e) => filter === 'all' || e.status === filter)
    .sort((a, b) => (a.status === b.status ? (a.status === 'active' ? (a.startDate || '').localeCompare(b.startDate || '') : (b.startDate || '').localeCompare(a.startDate || '')) : a.status === 'active' ? -1 : 1));
  const canCreate = isAdmin || profile.role === 'supervisor';

  return (
    <View style={{ flex: 1 }}>
      <Screen narrow>
        <View style={{ flexDirection: 'row', backgroundColor: '#E9EEEB', borderRadius: 16, padding: 4, marginBottom: 24 }}>
          {[{ key: 'all', label: 'All' }, ...FILTERS.filter((f) => f.key !== 'all')].map((f) => (
            <TouchableOpacity key={f.key} onPress={() => setFilter(f.key)} activeOpacity={0.85} style={{ flex: 1, paddingVertical: 9, borderRadius: 13, alignItems: 'center', backgroundColor: filter === f.key ? '#fff' : 'transparent' }}>
              <Text style={{ fontWeight: '700', color: filter === f.key ? colors.text : colors.muted }}>{f.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {list.length === 0 ? (
          <Empty icon="calendar-outline" text={isAdmin ? 'No events yet. Create one for a marriage, function or trip.' : 'No events shared with you.'} />
        ) : (
          list.map((ev, i) => (
            <TimelineItem key={ev.id} ev={ev} spent={spentFor(ev.id)} last={i === list.length - 1} showMoney={isAdmin} onPress={() => navigation.navigate('EventDetail', { id: ev.id })} />
          ))
        )}
        <View style={{ height: 90 }} />
      </Screen>
      {canCreate ? <Fab label="New event" onPress={() => navigation.navigate('EventForm')} /> : null}
    </View>
  );
}
