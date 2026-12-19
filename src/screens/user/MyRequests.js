import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useExpenses } from '../../hooks';
import { Screen, Grid, Chips, Empty, Loader, Button } from '../../components/ui';
import ExpenseCard from '../../components/ExpenseCard';
import HomeHeader from '../../components/HomeHeader';

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'info', label: 'Needs Info' },
  { key: 'pending', label: 'Pending' },
  { key: 'active', label: 'In Progress' },
  { key: 'done', label: 'Completed' },
  { key: 'rejected', label: 'Rejected' },
];

const match = (f, s) =>
  f === 'all' ||
  (f === 'info' && s === 'info_requested') ||
  (f === 'pending' && s === 'pending') ||
  (f === 'active' && ['approved', 'processing', 'partial', 'review'].includes(s)) ||
  (f === 'done' && ['processed', 'settled', 'paid'].includes(s)) ||
  (f === 'rejected' && ['rejected', 'cancelled'].includes(s));

export default function MyRequests({ navigation }) {
  const { profile } = useAuth();
  const expenses = useExpenses(profile);
  const [f, setF] = useState('all');
  if (!expenses) return <Loader />;

  const list = expenses.filter((e) => match(f, e.status));

  return (
    <Screen>
      <HomeHeader
        name={profile.name}
        stats={[
          { label: 'Pending', value: expenses.filter((e) => e.status === 'pending').length, onPress: () => setF('pending') },
          { label: 'Needs info', value: expenses.filter((e) => e.status === 'info_requested').length, onPress: () => setF('info') },
          { label: 'In progress', value: expenses.filter((e) => ['approved', 'processing', 'partial'].includes(e.status)).length, onPress: () => setF('active') },
        ]}
        actionLabel="New Expense Request"
        onAction={() => navigation.navigate('NewRequest')}
      />
      <Chips options={FILTERS} value={f} onChange={setF} />
      {list.length === 0 ? (
        <Empty text="No requests yet." />
      ) : (
        <Grid
          items={list}
          keyExtractor={(e) => e.id}
          renderItem={(e) => <ExpenseCard expense={e} onPress={() => navigation.navigate('ExpenseDetail', { id: e.id })} />}
        />
      )}
    </Screen>
  );
}
