import React from 'react';
import { Text } from '../../i18n/Text';
import { useAuth } from '../../context/AuthContext';
import { useExpenses, useUsers, useInbox, useBankTxns, useLoans, useEvents, useFundTxns } from '../../hooks';
import { computeLoan } from '../../utils/loan';
import { Screen, Grid, Stat, Title, Loader } from '../../components/ui';
import ExpenseCard from '../../components/ExpenseCard';
import { SpendReport } from '../../components/SpendCharts';
import { colors } from '../../theme';
import { goTo } from '../../navigation/navRef';
import { money, spentAmount } from '../../utils/format';

export default function AdminDashboard({ navigation }) {
  const { profile } = useAuth();
  const expenses = useExpenses(profile);
  const users = useUsers();
  const inbox = useInbox();
  const bankTxns = useBankTxns(profile);
  const loans = useLoans(profile);
  const events = useEvents(profile);
  const fundTxns = useFundTxns(profile);
  if (!expenses || !users) return <Loader />;

  const pendingUsers = users.filter((u) => u.status === 'pending').length;
  const pendingReq = expenses.filter((e) => e.status === 'pending');
  const inProgress = expenses.filter((e) => ['approved', 'processing', 'partial'].includes(e.status)).length;
  const toSettle = expenses.filter((e) => e.status === 'processed').reduce((s, e) => s + spentAmount(e), 0);

  const stats = [
    { label: 'Requests to approve', value: pendingReq.length, icon: 'document-text-outline', color: colors.warning, go: 'Requests' },
    {
      label: 'Bank payments to review',
      value: (bankTxns || []).filter((t) => t.status === 'pending').length,
      icon: 'card-outline',
      color: '#00897B',
      go: 'Bank',
    },
    { label: 'Accounts to approve', value: pendingUsers, icon: 'person-add-outline', color: colors.info, go: 'Users' },
    { label: 'With supervisors', value: inProgress, icon: 'construct-outline', color: '#7B4DD6', go: 'Requests' },
    { label: 'To settle with supervisors', value: money(toSettle), icon: 'swap-horizontal-outline', color: '#0E8C8C', go: 'Settlements' },
  ];
  const activeLoans = (loans || []).filter((l) => l.status === 'active');
  const toReceive = activeLoans.filter((l) => l.type === 'lent').reduce((s, l) => s + computeLoan(l).outstanding, 0);
  const toPay = activeLoans.filter((l) => l.type === 'borrowed').reduce((s, l) => s + computeLoan(l).outstanding, 0);
  const fundsHeld = (fundTxns || []).reduce((s, t) => s + (t.type === 'advance' ? 1 : -1) * Number(t.amount || 0), 0);
  if ((fundTxns || []).length) stats.push({ label: 'Advance held by supervisors', value: money(fundsHeld), icon: 'wallet-outline', color: '#1B7F5A', go: 'SupervisorFunds' });
  const activeEvents = (events || []).filter((e) => e.status === 'active').length;
  if (activeEvents) stats.push({ label: 'Active events', value: activeEvents, icon: 'calendar-outline', color: '#7B4DD6', go: 'Events' });
  if (activeLoans.length) {
    stats.push({ label: `Lent ${money(toReceive)} · Borrowed`, value: money(toPay), icon: 'wallet-outline', color: '#C0392B', go: 'Money' });
  }
  if (inbox?.length) {
    stats.unshift({ label: 'WhatsApp bills to match', value: inbox.length, icon: 'logo-whatsapp', color: '#25D366', go: 'WhatsAppInbox' });
  }

  return (
    <Screen>
      <Text style={{ fontSize: 15, color: colors.muted, marginBottom: 10 }}>Welcome, {profile.name}</Text>
      <Grid items={stats} keyExtractor={(s) => s.label} renderItem={(s) => <Stat {...s} onPress={() => goTo(navigation, s.go)} />} />

      <SpendReport expenses={expenses} />

      {pendingReq.length ? <Title>Latest requests to approve</Title> : null}
      <Grid
        items={pendingReq.slice(0, 6)}
        keyExtractor={(e) => e.id}
        renderItem={(e) => <ExpenseCard expense={e} showRequester onPress={() => navigation.navigate('ExpenseDetail', { id: e.id })} />}
      />
    </Screen>
  );
}
