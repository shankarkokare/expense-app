import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useExpenses } from '../../hooks';
import { Screen, Grid, Chips, Empty, Loader, Stat, Button } from '../../components/ui';
import ExpenseCard from '../../components/ExpenseCard';
import HomeHeader from '../../components/HomeHeader';
import { colors } from '../../theme';
import { money, spentAmount } from '../../utils/format';

const TABS = [
  { key: 'todo', label: 'To Process' },
  { key: 'review', label: 'Paid · In Review' },
  { key: 'processed', label: 'Paid · To Settle' },
  { key: 'settled', label: 'Settled' },
  { key: 'paid', label: 'Bank Paid' },
  { key: 'mine', label: 'My requests' },
];

export default function SupervisorTasks({ navigation }) {
  const { profile } = useAuth();
  const expenses = useExpenses(profile);
  const [tab, setTab] = useState('todo');
  if (!expenses) return <Loader />;

  const assigned = expenses.filter((e) => e.supervisorId === profile.id);
  const todo = assigned.filter((e) => ['approved', 'processing', 'partial'].includes(e.status));
  const due = assigned.filter((e) => e.status === 'processed');
  const list =
    tab === 'todo' ? todo : tab === 'mine' ? expenses.filter((e) => e.requestedBy === profile.id || e.raisedBy === profile.id) : assigned.filter((e) => e.status === tab);

  return (
    <Screen>
      <HomeHeader
        name={profile.name}
        stats={[
          { label: 'To process', value: todo.length, onPress: () => setTab('todo') },
          { label: 'Due from admin', value: money(due.reduce((s, e) => s + spentAmount(e), 0)), onPress: () => setTab('processed') },
        ]}
        actionLabel="New Expense Request"
        onAction={() => navigation.navigate('NewRequest')}
      />
      <Chips options={TABS} value={tab} onChange={setTab} />
      {list.length === 0 ? (
        <Empty text={tab === 'todo' ? 'No approved requests assigned to you right now.' : 'Nothing here yet.'} />
      ) : (
        <Grid
          items={list}
          keyExtractor={(e) => e.id}
          renderItem={(e) => <ExpenseCard expense={e} showRequester onPress={() => navigation.navigate('ExpenseDetail', { id: e.id })} />}
        />
      )}
    </Screen>
  );
}
