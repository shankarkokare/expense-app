import React, { useLayoutEffect, useState } from 'react';
import { View, Alert, TouchableOpacity } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useFundTxns, useExpenses } from '../../hooks';
import { addFundTxn, deleteFundTxn } from '../../services/db';
import { Screen, Card, Chips, Input, Button, Title, Label, Empty, Loader, styles as ui } from '../../components/ui';
import { colors, PAYMENT_MODES } from '../../theme';
import { money, fmtDateTime } from '../../utils/format';
import { fundSummary } from '../../utils/funds';

const TYPE = {
  advance: { label: 'Advance given', sign: '+', color: '#1B7F5A', icon: 'arrow-down-circle' },
  return: { label: 'Returned to admin', sign: '−', color: '#7F8C8D', icon: 'arrow-up-circle' },
  spend: { label: 'Spent on expense', sign: '−', color: '#C0392B', icon: 'receipt' },
};

// One supervisor's fund: balance, admin give/return form, and full ledger
export default function FundLedger({ route, navigation }) {
  const { profile } = useAuth();
  const isAdmin = profile.role === 'admin';
  const supervisorId = route.params?.supervisorId || profile.id;
  const supervisorName = route.params?.supervisorName || profile.name;
  const txns = useFundTxns(profile);
  const expenses = useExpenses(profile);
  const [type, setType] = useState('advance');
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState('UPI');
  const [ref, setRef] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useLayoutEffect(() => {
    navigation.setOptions({ title: isAdmin ? `${supervisorName}'s fund` : 'My advance fund' });
  }, [navigation, isAdmin, supervisorName]);

  if (!txns || !expenses) return <Loader />;
  const f = fundSummary(supervisorId, txns, expenses);
  const list = txns.filter((t) => t.supervisorId === supervisorId).sort((a, b) => (b.at || 0) - (a.at || 0));

  const save = () => {
    const a = Number(amount);
    if (!(a > 0)) return Alert.alert('Amount', 'Enter a valid amount.');
    if (type === 'return' && a > f.available)
      Alert.alert('Note', `This is more than the available balance (${money(f.available)}). Saving anyway.`);
    setBusy(true);
    addFundTxn(profile, { id: supervisorId, name: supervisorName }, { type, amount: a, mode, ref, note })
      .then(() => {
        setAmount('');
        setRef('');
        setNote('');
      })
      .catch((e) => Alert.alert('Error', e.message))
      .finally(() => setBusy(false));
  };

  return (
    <Screen narrow>
      <Card style={{ borderLeftWidth: 4, borderLeftColor: f.balance < 0 ? colors.danger : colors.primary }}>
        <Text style={{ color: colors.muted, fontWeight: '600' }}>{isAdmin ? `Balance with ${supervisorName}` : 'Advance balance with you'}</Text>
        <Text style={{ fontSize: 30, fontWeight: '800', color: f.balance < 0 ? colors.danger : colors.primary, marginTop: 4 }}>{money(f.balance)}</Text>
        <View style={[ui.row, { marginTop: 10 }]}>
          {[
            ['Given', f.given],
            ['Spent', f.spent],
            ['Returned', f.returned],
          ].map(([k, v]) => (
            <View key={k} style={{ flex: 1 }}>
              <Text style={{ color: colors.muted, fontSize: 12 }}>{k}</Text>
              <Text style={{ color: colors.text, fontWeight: '700' }}>{money(v)}</Text>
            </View>
          ))}
        </View>
        <Text style={{ color: colors.muted, fontSize: 13, marginTop: 10 }}>
          Reserved for approved pre-funded expenses: {money(f.committed)} · Available: {money(f.available)}
        </Text>
        {f.balance < 0 ? (
          <Text style={{ color: colors.danger, marginTop: 6 }}>
            {isAdmin ? `${supervisorName} has spent ${money(-f.balance)} of their own money. Give an advance to cover it.` : `You've spent ${money(-f.balance)} of your own money; the admin will top this up.`}
          </Text>
        ) : null}
      </Card>

      {isAdmin ? (
        <Card style={{ padding: 18 }}>
          <Chips
            options={[
              { key: 'advance', label: 'Give funds', icon: 'arrow-down-circle-outline' },
              { key: 'return', label: 'Record return', icon: 'arrow-up-circle-outline' },
            ]}
            value={type}
            onChange={setType}
            scroll={false}
          />
          <Input label="Amount (₹)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
          <Label>{type === 'advance' ? 'Given by' : 'Returned by'}</Label>
          <Chips options={PAYMENT_MODES.map((m) => ({ key: m, label: m }))} value={mode} onChange={setMode} scroll={false} />
          <Input label="Reference (optional)" value={ref} onChangeText={setRef} />
          <Input label="Note (optional)" value={note} onChangeText={setNote} placeholder="e.g. For fertilizer purchases this month" />
          <Button title={type === 'advance' ? 'Give Funds' : 'Record Return'} icon="checkmark" loading={busy} onPress={save} />
        </Card>
      ) : null}

      <Title>History</Title>
      {list.length === 0 ? (
        <Empty icon="wallet-outline" text="No fund movements yet." />
      ) : (
        list.map((t) => {
          const m = TYPE[t.type] || TYPE.advance;
          return (
            <Card key={t.id} onPress={t.expenseId ? () => navigation.navigate('ExpenseDetail', { id: t.expenseId }) : undefined}>
              <View style={[ui.row, { justifyContent: 'space-between' }]}>
                <View style={[ui.row, { flex: 1 }]}>
                  <Ionicons name={m.icon} size={20} color={m.color} style={{ marginRight: 8 }} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '700', color: colors.text }}>{m.label}</Text>
                    <Text style={{ color: colors.muted, fontSize: 12 }}>
                      {fmtDateTime(t.at)} · {t.byName}
                      {t.mode ? ` · ${t.mode}` : ''}
                      {t.ref ? ` · Ref ${t.ref}` : ''}
                    </Text>
                    {t.note ? <Text style={{ color: colors.text, fontSize: 13, marginTop: 2 }}>{t.note}</Text> : null}
                  </View>
                </View>
                <Text style={{ fontWeight: '800', color: m.color }}>
                  {m.sign}
                  {money(t.amount)}
                </Text>
              </View>
              {isAdmin && t.type !== 'spend' ? (
                <TouchableOpacity
                  style={{ alignSelf: 'flex-end', marginTop: 6 }}
                  onPress={() =>
                    Alert.alert('Delete this entry?', 'Only for mistakes. The balance will be recalculated.', [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Delete', style: 'destructive', onPress: () => deleteFundTxn(t.id).catch((e) => Alert.alert('Error', e.message)) },
                    ])
                  }
                >
                  <Text style={{ color: colors.danger, fontSize: 12 }}>Delete</Text>
                </TouchableOpacity>
              ) : null}
            </Card>
          );
        })
      )}
    </Screen>
  );
}
