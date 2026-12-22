import React, { useState } from 'react';
import { Alert } from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { useSettlements, useFundTxns, useExpenses } from '../../hooks';
import { fundSummary } from '../../utils/funds';
import { money } from '../../utils/format';
import { colors } from '../../theme';
import { View } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { confirmSettlement } from '../../services/db';
import { Screen, Grid, Button, Empty, Loader, Card, Title } from '../../components/ui';
import { SettlementCard } from '../admin/AdminSettlements';

function ConfirmButton({ id }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      small
      title="Confirm Received"
      icon="checkmark-done"
      loading={busy}
      style={{ marginTop: 12 }}
      onPress={async () => {
        setBusy(true);
        try {
          await confirmSettlement(id);
        } catch (e) {
          Alert.alert('Error', e.message);
          setBusy(false);
        }
      }}
    />
  );
}

export default function SupervisorSettlements({ navigation }) {
  const { profile } = useAuth();
  const settlements = useSettlements(profile);
  const txns = useFundTxns(profile);
  const expenses = useExpenses(profile);
  if (!settlements || !txns || !expenses) return <Loader />;
  const f = fundSummary(profile.id, txns, expenses);

  return (
    <Screen>
      <Card onPress={() => navigation.navigate('FundLedger')} style={{ borderLeftWidth: 4, borderLeftColor: f.balance < 0 ? colors.danger : colors.primary }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Ionicons name="wallet-outline" size={22} color={colors.primary} style={{ marginRight: 8 }} />
          <Text style={{ fontWeight: '700', color: colors.text, flex: 1 }}>My advance fund</Text>
          <Ionicons name="chevron-forward" size={20} color={colors.muted} />
        </View>
        <Text style={{ fontSize: 24, fontWeight: '800', color: f.balance < 0 ? colors.danger : colors.primary, marginTop: 6 }}>{money(f.balance)}</Text>
        <Text style={{ color: colors.muted, fontSize: 13 }}>Reserved for approved expenses {money(f.committed)} · Available {money(f.available)}</Text>
      </Card>
      <Title>Reimbursements from admin</Title>
      {settlements.length === 0 ? (
        <Empty icon="cash-outline" text="No settlements from admin yet." />
      ) : (
        <Grid
          items={settlements}
          keyExtractor={(s) => s.id}
          renderItem={(s) => <SettlementCard s={s} footer={s.status === 'pending' ? <ConfirmButton id={s.id} /> : null} />}
        />
      )}
    </Screen>
  );
}
