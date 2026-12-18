import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useExpenses } from '../../hooks';
import { Screen, Grid, Chips, Empty, Loader, Button } from '../../components/ui';
import ExpenseCard from '../../components/ExpenseCard';
import { CATEGORIES } from '../../theme';

const FILTERS = [
  { key: 'pending', label: 'To Approve' },
  { key: 'info_requested', label: 'Needs Info' },
  { key: 'approved', label: 'Approved' },
  { key: 'processing', label: 'Processing' },
  { key: 'partial', label: 'Partial Paid' },
  { key: 'processed', label: 'To Settle' },
  { key: 'settled', label: 'Settled' },
  { key: 'paid', label: 'Paid' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'all', label: 'All' },
];
const CATS = [{ key: 'all', label: 'All categories' }, ...CATEGORIES];

export default function AdminRequests({ navigation }) {
  const { profile } = useAuth();
  const expenses = useExpenses(profile);
  const [status, setStatus] = useState('pending');
  const [cat, setCat] = useState('all');
  if (!expenses) return <Loader />;

  const list = expenses.filter((e) => (status === 'all' || e.status === status) && (cat === 'all' || e.category === cat));

  return (
    <Screen>
      <Button title="Add Personal Expense" icon="person-add-outline" variant="light" onPress={() => navigation.navigate('NewRequest')} style={{ marginBottom: 12 }} />
      <Chips options={FILTERS} value={status} onChange={setStatus} />
      <Chips options={CATS} value={cat} onChange={setCat} />
      {list.length === 0 ? (
        <Empty text="No requests here." />
      ) : (
        <Grid
          items={list}
          keyExtractor={(e) => e.id}
          renderItem={(e) => (
            <ExpenseCard expense={e} showRequester showSupervisor onPress={() => navigation.navigate('ExpenseDetail', { id: e.id })} />
          )}
        />
      )}
    </Screen>
  );
}
