import React, { useState } from 'react';
import { View, Alert } from 'react-native';
import { Text } from '../i18n/Text';
import { useExpenses, useFundTxns } from '../hooks';
import * as api from '../services/db';
import { Card, Title, Chips, Input, Button, styles as ui } from './ui';
import { colors } from '../theme';
import { money, fmtDate } from '../utils/format';
import { fundSummary } from '../utils/funds';

// Admin reviews an expense the supervisor already paid, then settles it:
//   • from the advance the supervisor holds (settled now), or
//   • later from Settlements (post settlement)
export default function ReviewPaid({ expense: e, profile }) {
  const expenses = useExpenses(profile);
  const txns = useFundTxns(profile);
  const f = fundSummary(e.supervisorId, txns || [], expenses || []);
  const paid = Number(e.paidAmount || 0);
  const canAdvance = f.available >= paid;
  const [how, setHow] = useState(canAdvance ? 'advance' : 'later');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (fn, msg) => {
    setBusy(true);
    try {
      await fn();
      Alert.alert('Done', msg);
    } catch (err) {
      Alert.alert('Error', err.message);
    } finally {
      setBusy(false);
    }
  };
  const approve = () =>
    run(
      () => api.reviewPaidExpense(e, profile, canAdvance ? how : 'later', note),
      how === 'advance' && canAdvance
        ? `Reviewed and settled from ${e.supervisorName}'s advance (${money(f.available - paid)} left).`
        : `Reviewed. Settle ${money(paid)} with ${e.supervisorName} from Settlements.`
    );

  return (
    <Card style={{ padding: 18 }}>
      <Title style={{ marginTop: 0 }}>Review payment</Title>
      <View style={{ backgroundColor: '#F4ECF8', borderRadius: 14, padding: 12, marginBottom: 12 }}>
        <Text style={{ color: '#6C3483', fontWeight: '700' }}>
          {e.supervisorName} already paid {money(paid)}
        </Text>
        <Text style={{ color: colors.muted, marginTop: 2 }}>
          {e.paymentMode}
          {e.paymentRef ? ` · Ref ${e.paymentRef}` : ''}
          {e.paidOn ? ` · ${fmtDate(e.paidOn)}` : ''}
        </Text>
      </View>
      <Chips
        options={[
          ...(canAdvance ? [{ key: 'advance', label: `From advance (${money(f.available)})`, icon: 'wallet-outline' }] : []),
          { key: 'later', label: 'Settle later', icon: 'time-outline' },
        ]}
        value={canAdvance ? how : 'later'}
        onChange={setHow}
        scroll={false}
      />
      <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 12 }}>
        {canAdvance
          ? how === 'advance'
            ? `${money(paid)} is deducted from the advance ${e.supervisorName} holds. Nothing more to pay.`
            : `You reimburse ${e.supervisorName} later from Settlements.`
          : `${e.supervisorName} has only ${money(Math.max(0, f.available))} advance, so this is settled later from Settlements.`}
      </Text>
      <Input label="Note (required to reject)" value={note} onChangeText={setNote} multiline />
      <View style={ui.row}>
        <Button title="Approve" icon="checkmark" style={{ flex: 1, marginRight: 8 }} loading={busy} onPress={approve} />
        <Button
          title="Reject"
          icon="close"
          variant="danger"
          style={{ flex: 1 }}
          disabled={busy}
          onPress={() => (note.trim() ? run(() => api.rejectExpense(e, profile, note), 'Rejected.') : Alert.alert('Reason needed', 'Enter a note explaining the rejection.'))}
        />
      </View>
    </Card>
  );
}
