import React, { useLayoutEffect, useState } from 'react';
import { View, Text, Alert, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useEvent, useEventExpenses } from '../../hooks';
import { setEventStatus, deleteEvent } from '../../services/db';
import { Screen, Grid, Card, Field, Title, Chips, Button, Badge, Empty, Loader, useLayout, styles as ui } from '../../components/ui';
import ExpenseCard from '../../components/ExpenseCard';
import { colors, CATEGORIES, EVENT_STATUS } from '../../theme';
import { money, fmtDate, spentAmount, catOf } from '../../utils/format';
import { eventType } from './EventsScreen';
import { shareEventReport } from '../../utils/eventReportPdf';

const COUNTED = ['approved', 'processing', 'partial', 'review', 'processed', 'settled', 'paid'];
const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'counted', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
];

export default function EventDetail({ route, navigation }) {
  const { id } = route.params;
  const { profile } = useAuth();
  const { isTablet } = useLayout();
  const ev = useEvent(id);
  const isAdmin = profile.role === 'admin';
  // members the admin allowed to see every expense of this event
  const canSeeAll = !isAdmin && !!ev && (ev.expenseViewers || []).includes(profile.id);
  const expenses = useEventExpenses(profile, id, canSeeAll);
  const fullView = isAdmin || canSeeAll;
  const [filter, setFilter] = useState('all');
  const [showAccess, setShowAccess] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [delBusy, setDelBusy] = useState(false);
  // admin manages every event; a supervisor manages the events they created
  const canManage = !!ev && (isAdmin || (profile.role === 'supervisor' && ev.createdBy === profile.id));

  useLayoutEffect(() => {
    navigation.setOptions({
      title: ev ? ev.name : 'Event',
      headerRight:
        canManage
          ? () => (
              <TouchableOpacity onPress={() => navigation.navigate('EventForm', { event: ev })}>
                <Ionicons name="create-outline" size={24} color={colors.primary} />
              </TouchableOpacity>
            )
          : undefined,
    });
  }, [navigation, ev, canManage]);

  if (ev === null || !expenses) return <Loader />;
  if (ev === false) return <Screen><Empty text="Event not found or you don't have access." /></Screen>;

  const t = eventType(ev.type);
  const counted = expenses.filter((e) => COUNTED.includes(e.status));
  const spent = counted.reduce((s, e) => s + spentAmount(e), 0);
  const pending = expenses.filter((e) => e.status === 'pending').reduce((s, e) => s + Number(e.amount || 0), 0);
  // Admin approves expenses but does not raise them; granted members add them
  const canAdd = ev.status === 'active' && !isAdmin && (ev.members || []).includes(profile.id);
  const list = expenses.filter(
    (e) =>
      filter === 'all' ||
      (filter === 'pending' && e.status === 'pending') ||
      (filter === 'counted' && COUNTED.includes(e.status)) ||
      (filter === 'rejected' && ['rejected', 'cancelled'].includes(e.status))
  );

  const byCat = CATEGORIES.map((c) => ({ ...c, value: counted.filter((e) => e.category === c.key).reduce((s, e) => s + spentAmount(e), 0) })).filter((c) => c.value > 0);
  const byPerson = {};
  counted.forEach((e) => {
    byPerson[e.requestedByName] = (byPerson[e.requestedByName] || 0) + spentAmount(e);
  });

  const toggleStatus = () =>
    Alert.alert(ev.status === 'active' ? 'Mark event as completed?' : 'Reopen event?', ev.status === 'active' ? 'No new expenses can be added after this.' : '', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Yes', onPress: () => setEventStatus(ev.id, ev.status === 'active' ? 'completed' : 'active') },
    ]);

  const removeEvent = () =>
    Alert.alert(
      `Delete "${ev.name}"?`,
      expenses.length
        ? `The event is deleted permanently. Its ${expenses.length} expense${expenses.length === 1 ? '' : 's'} are kept (with the event name) but no longer linked to an event.`
        : 'The event is deleted permanently.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setDelBusy(true);
            try {
              await deleteEvent(ev, profile);
              navigation.goBack();
            } catch (err) {
              Alert.alert('Could not delete', err.message);
              setDelBusy(false);
            }
          },
        },
      ]
    );

  const info = (
    <View style={{ flex: 1 }}>
      <Card>
        <View style={[ui.row, { justifyContent: 'space-between', marginBottom: 6 }]}>
          <View style={ui.row}>
            <Ionicons name={t.icon} size={20} color={t.color} style={{ marginRight: 6 }} />
            <Text style={{ fontWeight: '700', color: t.color }}>{t.label}</Text>
          </View>
          <Badge meta={EVENT_STATUS[ev.status]} />
        </View>
        <Field label="Dates" value={`${fmtDate(ev.startDate)}${ev.endDate && ev.endDate !== ev.startDate ? ' – ' + fmtDate(ev.endDate) : ''}`} />
        {ev.location ? <Field label="Location" value={ev.location} /> : null}
        {ev.description ? <Field label="Description" value={ev.description} /> : null}
        {/* who has access: hidden until the small round button is tapped */}
        <TouchableOpacity onPress={() => setShowAccess((v) => !v)} activeOpacity={0.7} style={[ui.row, { marginTop: 6 }]} accessibilityLabel="Show who has access">
          <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center', marginRight: 8 }}>
            <Ionicons name={showAccess ? 'chevron-up' : 'people'} size={14} color={colors.primary} />
          </View>
          <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 13 }}>
            {showAccess ? 'Hide access' : `Who has access (${Object.keys(ev.memberNames || {}).length})`}
          </Text>
        </TouchableOpacity>
        {showAccess ? (
          <View style={{ marginTop: 8 }}>
            <Field label="People with access" value={Object.values(ev.memberNames || {}).join(', ') || 'Admin only'} />
            {(ev.expenseViewers || []).length ? (
              <Field label="Can see all expenses" value={(ev.expenseViewers || []).map((uid) => ev.memberNames?.[uid]).filter(Boolean).join(', ')} />
            ) : null}
          </View>
        ) : null}
      </Card>

      {fullView ? (
        <Card>
          <Title style={{ marginTop: 0 }}>Budget & spending</Title>
          <View style={[ui.row, { justifyContent: 'space-between' }]}>
            <Text style={{ fontSize: 24, fontWeight: '800', color: colors.text }}>{money(spent)}</Text>
            {ev.budget ? <Text style={{ color: spent > ev.budget ? colors.danger : colors.muted }}>of {money(ev.budget)}</Text> : null}
          </View>
          {ev.budget ? (
            <>
              <View style={{ height: 8, backgroundColor: colors.border, borderRadius: 4, marginTop: 8 }}>
                <View style={{ height: 8, width: `${Math.min(1, spent / ev.budget) * 100}%`, backgroundColor: spent > ev.budget ? colors.danger : t.color, borderRadius: 4 }} />
              </View>
              <Text style={{ color: spent > ev.budget ? colors.danger : colors.primaryDark, marginTop: 6, fontWeight: '600' }}>
                {spent > ev.budget ? `Over budget by ${money(spent - ev.budget)}` : `${money(ev.budget - spent)} left`}
              </Text>
            </>
          ) : null}
          {pending ? <Text style={{ color: colors.warning, marginTop: 6 }}>+ {money(pending)} awaiting approval</Text> : null}

          {byCat.length ? (
            <View style={{ marginTop: 12 }}>
              {byCat.map((c) => (
                <View key={c.key} style={[ui.row, { justifyContent: 'space-between', paddingVertical: 3 }]}>
                  <View style={ui.row}>
                    <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: c.color, marginRight: 6 }} />
                    <Text style={{ color: colors.text }}>{catOf(c.key).label}</Text>
                  </View>
                  <Text style={{ color: colors.text }}>{money(c.value)}</Text>
                </View>
              ))}
            </View>
          ) : null}
          {Object.keys(byPerson).length > 1 ? (
            <View style={{ marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
              <Text style={{ color: colors.muted, fontSize: 12, marginBottom: 4 }}>BY PERSON</Text>
              {Object.entries(byPerson).map(([name, amt]) => (
                <View key={name} style={[ui.row, { justifyContent: 'space-between', paddingVertical: 3 }]}>
                  <Text style={{ color: colors.text }}>{name}</Text>
                  <Text style={{ color: colors.text }}>{money(amt)}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </Card>
      ) : (
        <Card>
          <Text style={{ color: colors.muted }}>Your approved expenses for this event</Text>
          <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text, marginTop: 4 }}>{money(spent)}</Text>
          {pending ? <Text style={{ color: colors.warning, marginTop: 4 }}>+ {money(pending)} awaiting approval</Text> : null}
        </Card>
      )}

      <Button
        title={fullView ? 'Event Report (PDF)' : 'My Expenses Report (PDF)'}
        icon="document-text-outline"
        variant="light"
        loading={pdfBusy}
        onPress={async () => {
          setPdfBusy(true);
          try {
            await shareEventReport(ev, expenses, { preparedBy: profile.name });
          } catch (err) {
            Alert.alert('Could not create the report', err.message);
          } finally {
            setPdfBusy(false);
          }
        }}
        style={{ marginBottom: 12 }}
      />
      {canManage ? (
        <>
          <Button title="Edit Event" variant="outline" icon="create-outline" onPress={() => navigation.navigate('EventForm', { event: ev })} style={{ marginBottom: 12 }} />
          <Button title={ev.status === 'active' ? 'Mark Event Completed' : 'Reopen Event'} variant="outline" icon={ev.status === 'active' ? 'checkmark-done' : 'refresh'} onPress={toggleStatus} style={{ marginBottom: 12 }} />
        </>
      ) : null}
      {isAdmin ? <Button title="Delete Event" variant="danger" icon="trash-outline" loading={delBusy} onPress={removeEvent} style={{ marginBottom: 12 }} /> : null}
    </View>
  );

  const items = (
    <View style={{ flex: 1 }}>
      {canAdd ? (
        <Button title="Add Expense to Event" icon="add" onPress={() => navigation.navigate('NewRequest', { eventId: ev.id })} style={{ marginBottom: 12 }} />
      ) : !isAdmin && ev.status !== 'active' ? (
        <Text style={{ color: colors.muted, marginBottom: 12 }}>This event is completed. New expenses can't be added.</Text>
      ) : null}
      <Title style={{ marginTop: 0 }}>{fullView ? `Expenses (${expenses.length})` : `My expenses (${expenses.length})`}</Title>
      <Chips options={FILTERS} value={filter} onChange={setFilter} />
      {list.length === 0 ? (
        <Empty text="No expenses here yet." />
      ) : (
        list.map((e) => <ExpenseCard key={e.id} expense={e} showRequester={fullView} hideEvent onPress={() => navigation.navigate('ExpenseDetail', { id: e.id })} />)
      )}
    </View>
  );

  return (
    <Screen>
      {isTablet ? (
        <View style={{ flexDirection: 'row' }}>
          {info}
          <View style={{ width: 16 }} />
          {items}
        </View>
      ) : (
        <>
          {info}
          {items}
        </>
      )}
    </Screen>
  );
}
