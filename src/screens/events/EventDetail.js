import React, { useLayoutEffect, useState } from 'react';
import { View, Alert, TouchableOpacity } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useEvent, useEventExpenses, usePlan } from '../../hooks';
import { setEventStatus, deleteEvent } from '../../services/db';
import { Screen, Grid, Card, Field, Title, Chips, Button, Badge, Empty, Loader, useLayout, styles as ui } from '../../components/ui';
import ExpenseCard from '../../components/ExpenseCard';
import EventVendorGroups from '../../components/EventVendorGroups';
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

const AV_COLORS = ['#2D6CDF', '#D81B60', '#E8710A', '#7B4DD6', '#0E8C6A', '#0288D1'];
const initials = (n) =>
  (n || '?')
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

export default function EventDetail({ route, navigation }) {
  const { id } = route.params;
  const { profile } = useAuth();
  const { isTablet } = useLayout();
  const ev = useEvent(id);
  const plan = usePlan(ev ? id : null); // event management data, added to the export
  const isAdmin = profile.role === 'admin';
  // members the admin allowed to see every expense of this event
  const canSeeAll = !isAdmin && !!ev && (ev.expenseViewers || []).includes(profile.id);
  const expenses = useEventExpenses(profile, id, canSeeAll);
  const fullView = isAdmin || canSeeAll;
  const [filter, setFilter] = useState('all');
  const [byVendor, setByVendor] = useState(false);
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

  const exportPdf = async () => {
    setPdfBusy(true);
    try {
      await shareEventReport(ev, expenses, { preparedBy: profile.name, plan: plan || [], spent });
    } catch (err) {
      Alert.alert('Could not create the report', err.message);
    } finally {
      setPdfBusy(false);
    }
  };
  const acts = [
    canAdd && { key: 'add', icon: 'add', label: 'Expense', c: '#1B7F5A', go: () => navigation.navigate('NewRequest', { eventId: ev.id }) },
    { key: 'manage', icon: 'clipboard-outline', label: 'Manage', c: '#5E35B1', go: () => navigation.navigate('EventManage', { eventId: ev.id, spent }) },
    { key: 'pdf', icon: 'share-outline', label: pdfBusy ? '…' : 'Export', c: '#2D6CDF', go: exportPdf },
    canManage && { key: 'edit', icon: 'create-outline', label: 'Edit', c: '#E8710A', go: () => navigation.navigate('EventForm', { event: ev }) },
    canManage && { key: 'done', icon: ev.status === 'active' ? 'checkmark-done' : 'refresh', label: ev.status === 'active' ? 'Complete' : 'Reopen', c: '#7B4DD6', go: toggleStatus },
    isAdmin && { key: 'del', icon: 'trash-outline', label: delBusy ? '…' : 'Delete', c: '#D64545', go: removeEvent },
  ].filter(Boolean);
  const actionRow = (
    <View style={{ flexDirection: 'row', justifyContent: 'space-around', backgroundColor: '#fff', borderRadius: 22, paddingVertical: 12, marginBottom: 12, shadowColor: '#0B3D2A', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2 }}>
      {acts.map((a) => (
        <TouchableOpacity key={a.key} onPress={a.go} activeOpacity={0.8} style={{ alignItems: 'center', minWidth: 56 }} accessibilityLabel={a.label}>
          <View style={{ width: a.key === 'add' ? 48 : 42, height: a.key === 'add' ? 48 : 42, borderRadius: 24, backgroundColor: a.key === 'add' ? a.c : a.c + '18', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={a.icon} size={a.key === 'add' ? 24 : 19} color={a.key === 'add' ? '#fff' : a.c} />
          </View>
          <Text style={{ fontSize: 11, fontWeight: '700', color: a.key === 'add' ? a.c : colors.text, marginTop: 5 }}>{a.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );

  const info = (
    <View style={{ flex: 1 }}>
      <Card>
        <View style={[ui.row, { justifyContent: 'space-between', marginBottom: 6 }]}>
          <View />
          <Badge meta={EVENT_STATUS[ev.status]} />
        </View>
        <Field label="Dates" value={`${fmtDate(ev.startDate)}${ev.endDate && ev.endDate !== ev.startDate ? ' – ' + fmtDate(ev.endDate) : ''}`} />
        {ev.location ? <Field label="Location" value={ev.location} /> : null}
        {ev.description ? <Field label="Description" value={ev.description} /> : null}
        {/* who has access: small round initials; tap one to see the name */}
        {Object.keys(ev.memberNames || {}).length ? (
          <View style={[ui.row, { marginTop: 10, flexWrap: 'wrap' }]}>
            <Text style={{ color: colors.muted, fontSize: 12, marginRight: 8 }}>Access</Text>
            {Object.entries(ev.memberNames || {}).map(([uid, name], k) => {
              const c = AV_COLORS[k % AV_COLORS.length];
              const viewer = (ev.expenseViewers || []).includes(uid);
              return (
                <TouchableOpacity
                  key={uid}
                  onPress={() => Alert.alert(name, viewer ? 'Has access and can see all expenses.' : 'Has access to this event.')}
                  activeOpacity={0.8}
                  style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: c, alignItems: 'center', justifyContent: 'center', marginRight: 6, marginBottom: 4, borderWidth: viewer ? 2 : 0, borderColor: '#F5B700' }}
                >
                  <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>{initials(name)}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : null}
      </Card>
      {actionRow}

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
        </Card>
      ) : (
        <Card>
          <Text style={{ color: colors.muted }}>Your approved expenses for this event</Text>
          <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text, marginTop: 4 }}>{money(spent)}</Text>
          {pending ? <Text style={{ color: colors.warning, marginTop: 4 }}>+ {money(pending)} awaiting approval</Text> : null}
        </Card>
      )}

    </View>
  );

  const items = (
    <View style={{ flex: 1 }}>
      {!canAdd && !isAdmin && ev.status !== 'active' ? (
        <Text style={{ color: colors.muted, marginBottom: 12 }}>This event is completed. New expenses can't be added.</Text>
      ) : null}
      <Title style={{ marginTop: 0 }}>{fullView ? `Expenses (${expenses.length})` : `My expenses (${expenses.length})`}</Title>
      <Chips options={[{ key: 'all', label: 'All expenses' }, { key: 'vendor', label: 'By vendor' }]} value={byVendor ? 'vendor' : 'all'} onChange={(k) => setByVendor(k === 'vendor')} />
      {byVendor ? null : <Chips options={FILTERS} value={filter} onChange={setFilter} />}
      {byVendor ? (
        expenses.length ? <EventVendorGroups ev={ev} expenses={expenses} preparedBy={profile.name} onOpen={(e) => navigation.navigate('ExpenseDetail', { id: e.id })} /> : <Empty text="No expenses here yet." />
      ) : list.length === 0 ? (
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
