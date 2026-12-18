import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { useExpenses } from '../../hooks';
import { Screen, Loader } from '../../components/ui';
import { SpendReport } from '../../components/SpendCharts';

// Supervisor sees requests assigned to them; user sees their own requests.
export default function ReportsScreen() {
  const { profile } = useAuth();
  const expenses = useExpenses(profile);
  if (!expenses) return <Loader />;
  return (
    <Screen>
      <SpendReport
        expenses={expenses}
        title={profile.role === 'supervisor' ? 'Expenses I handled' : 'My spending by category'}
      />
    </Screen>
  );
}
