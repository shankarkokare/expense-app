import React from 'react';
import { View, Alert } from 'react-native';
import { Text } from '../../i18n/Text';
import { deleteSettlement } from '../../services/db';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useExpenses, useSettlements } from '../../hooks';
import { Screen, Grid, Card, Title, Badge, Empty, Loader, Button, styles as ui } from '../../components/ui';
import { colors, SETTLEMENT_STATUS } from '../../theme';
import { money, fmtDateTime, spentAmount } from '../../utils/format';

export function SettlementCard({ s, footer }) {
  return (
    <Card>
      <View style={[ui.row, { justifyContent: 'space-between' }]}>
        <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>{money(s.amount)}</Text>
        <Badge meta={SETTLEMENT_STATUS[s.status]} />
      </View>
      <Text style={{ color: colors.muted, marginTop: 4 }}>
        {s.supervisorName} · {s.count} expense{s.count === 1 ? '' : 's'} · {s.mode}
        {s.ref ? ` · Ref ${s.ref}` : ''}
      </Text>
      <Text style={{ color: colors.muted, marginTop: 2 }}>{fmtDateTime(s.createdAt)}</Text>
      {s.note ? <Text style={{ color: colors.text, marginTop: 6 }}>{s.note}</Text> : null}
      {footer}
    </Card>
  );
}

export default function AdminSettlements({ navigation }) {
  const { profile } = useAuth();
  const expenses = useExpenses(profile);
  const settlements = useSettlements(profile);
  if (!expenses || !settlements) return <Loader />;

  // Group "paid, awaiting settlement" expenses by supervisor
  const groups = {};
  expenses
    .filter((e) => e.status === 'processed')
    .forEach((e) => {
      const g = (groups[e.supervisorId] = groups[e.supervisorId] || { id: e.supervisorId, name: e.supervisorName, total: 0, count: 0 });
      g.total += spentAmount(e);
      g.count += 1;
    });
  const pending = Object.values(groups);

  return (
    <Screen>
      <Card onPress={() => navigation.navigate('SupervisorFunds')} style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Ionicons name="wallet-outline" size={22} color={colors.primary} style={{ marginRight: 10 }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '700', color: colors.text }}>Supervisor funds (advances)</Text>
          <Text style={{ color: colors.muted, fontSize: 13 }}>Give advances for pre-funded expenses · see balances</Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.muted} />
      </Card>
      <Title>Due to supervisors (post-fund)</Title>
      {pending.length ? (
        <Button
          title={`Batch settle · ${money(pending.reduce((t, g) => t + g.total, 0))}`}
          icon="checkmark-done-circle-outline"
          onPress={() => navigation.navigate('Settle', {})}
          style={{ marginBottom: 12 }}
        />
      ) : null}
      {pending.length === 0 ? (
        <Empty icon="checkmark-done-outline" text="Nothing to settle. All supervisor payments are settled." />
      ) : (
        <Grid
          items={pending}
          keyExtractor={(g) => g.id}
          renderItem={(g) => (
            <Card onPress={() => navigation.navigate('Settle', { supervisorId: g.id, supervisorName: g.name })}>
              <View style={[ui.row, { justifyContent: 'space-between' }]}>
                <View>
                  <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>{g.name}</Text>
                  <Text style={{ color: colors.muted, marginTop: 2 }}>
                    {g.count} paid expense{g.count === 1 ? '' : 's'}
                  </Text>
                </View>
                <View style={ui.row}>
                  <Text style={{ fontSize: 17, fontWeight: '700', color: '#0E8C8C', marginRight: 6 }}>{money(g.total)}</Text>
                  <Ionicons name="chevron-forward" size={20} color={colors.muted} />
                </View>
              </View>
            </Card>
          )}
        />
      )}

      <Title>Settlement history</Title>
      {settlements.length === 0 ? (
        <Empty icon="time-outline" text="No settlements recorded yet." />
      ) : (
        <Grid
          items={settlements}
          keyExtractor={(s) => s.id}
          renderItem={(s) => (
            <SettlementCard
              s={s}
              footer={
                <Button
                  small
                  variant="outline"
                  icon="trash-outline"
                  title="Delete settlement"
                  onPress={() =>
                    Alert.alert(
                      'Delete this settlement?',
                      `${money(s.amount)} with ${s.supervisorName}. Its ${s.count} expense${s.count === 1 ? '' : 's'} go back to "Processed" so you can settle them again.`,
                      [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Delete', style: 'destructive', onPress: () => deleteSettlement(s, profile).catch((e) => Alert.alert('Error', e.message)) },
                      ]
                    )
                  }
                  style={{ alignSelf: 'flex-start', marginTop: 10, borderColor: colors.danger }}
                />
              }
            />
          )}
        />
      )}
    </Screen>
  );
}
