import React from 'react';
import { View } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useUsers, useFundTxns, useExpenses } from '../../hooks';
import { Screen, Grid, Card, Stat, Title, Empty, Loader, styles as ui } from '../../components/ui';
import { colors } from '../../theme';
import { money } from '../../utils/format';
import { fundSummary } from '../../utils/funds';

// Admin: advance money held by each supervisor
export default function SupervisorFunds({ navigation }) {
  const { profile } = useAuth();
  const users = useUsers();
  const txns = useFundTxns(profile);
  const expenses = useExpenses(profile);
  if (!users || !txns || !expenses) return <Loader />;

  const sups = users.filter((u) => u.role === 'supervisor' && u.status === 'approved');
  const rows = sups.map((s) => ({ ...s, f: fundSummary(s.id, txns, expenses) }));
  const totalHeld = rows.reduce((t, r) => t + r.f.balance, 0);
  const totalCommitted = rows.reduce((t, r) => t + r.f.committed, 0);

  return (
    <Screen>
      <Text style={{ color: colors.muted, marginBottom: 12 }}>
        Give supervisors an advance. Expenses you approve as "pre-funded" are paid from it, with no reimbursement needed afterwards.
      </Text>
      <Grid
        items={[
          { label: 'Held by supervisors', value: money(totalHeld), icon: 'wallet-outline', color: colors.primary },
          { label: 'Reserved for approved expenses', value: money(totalCommitted), icon: 'lock-closed-outline', color: colors.warning },
        ]}
        keyExtractor={(s) => s.label}
        renderItem={(s) => <Stat {...s} />}
      />
      <Title>Supervisors</Title>
      {rows.length === 0 ? (
        <Empty icon="people-outline" text="No active supervisors yet." />
      ) : (
        <Grid
          items={rows}
          keyExtractor={(r) => r.id}
          renderItem={(r) => (
            <Card onPress={() => navigation.navigate('FundLedger', { supervisorId: r.id, supervisorName: r.name })}>
              <View style={[ui.row, { justifyContent: 'space-between' }]}>
                <View style={[ui.row, { flex: 1 }]}>
                  <Ionicons name="person-circle-outline" size={24} color={colors.primary} style={{ marginRight: 8 }} />
                  <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text, flex: 1 }}>{r.name}</Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color={colors.muted} />
              </View>
              <View style={[ui.row, { marginTop: 10 }]}>
                {[
                  ['Balance', r.f.balance, r.f.balance < 0 ? colors.danger : colors.text],
                  ['Reserved', r.f.committed, colors.warning],
                  ['Available', r.f.available, r.f.available < 0 ? colors.danger : colors.primary],
                ].map(([k, v, c]) => (
                  <View key={k} style={{ flex: 1 }}>
                    <Text style={{ color: colors.muted, fontSize: 12 }}>{k}</Text>
                    <Text style={{ color: c, fontWeight: '700' }}>{money(v)}</Text>
                  </View>
                ))}
              </View>
              {r.f.balance < 0 ? (
                <Text style={{ color: colors.danger, fontSize: 12, marginTop: 6 }}>Supervisor spent more than the advance: you owe {money(-r.f.balance)}.</Text>
              ) : null}
            </Card>
          )}
        />
      )}
    </Screen>
  );
}
