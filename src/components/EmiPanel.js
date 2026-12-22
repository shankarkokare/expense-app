import React, { useState } from 'react';
import { View, Alert } from 'react-native';
import { Text } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { recordEmi, missEmi, changeEmiRate, recordExtraPayment } from '../services/db';
import { Card, Title, Input, Button, Chips, Field, styles as ui } from './ui';
import DateField from './DateField';
import { colors } from '../theme';
import { money, fmtDate, todayISO, isISODate } from '../utils/format';
import { monthInterest, monthsFor, emiFor } from '../utils/loan';

const verb = (loan) => (loan.type === 'borrowed' ? 'deducted / paid' : 'received');

// "Was the EMI deducted?" form, used in the pop-up and on the loan screen
export function EmiConfirm({ loan, profile, onDone, compact }) {
  const rp = loan.repayment;
  const due = loan.emiState.nextDueDate;
  const [amount, setAmount] = useState(String(rp.emiAmount));
  const [extra, setExtra] = useState('');
  const [date, setDate] = useState(due);
  const [busy, setBusy] = useState(false);
  const interest = monthInterest(loan.emiState.outstanding, loan.rate);

  const yes = async () => {
    if (!(Number(amount) > 0)) return Alert.alert('Amount', 'Enter the EMI amount.');
    if (!isISODate(date)) return Alert.alert('Date', 'Use format YYYY-MM-DD.');
    setBusy(true);
    try {
      const r = await recordEmi(loan, profile, { amount, extra, date });
      Alert.alert(
        r.closed ? 'Loan fully repaid 🎉' : 'EMI recorded',
        r.closed
          ? 'Nothing is outstanding now. The loan has been closed.'
          : `Interest ${money(r.interest)} · principal ${money(r.principalPart + r.extraPaid)}\nOutstanding now ${money(r.state.outstanding)}${r.state.remainingMonths ? ` · ${r.state.remainingMonths} months left` : ''}`
      );
      onDone && onDone();
    } catch (e) {
      Alert.alert('Error', e.message);
    } finally {
      setBusy(false);
    }
  };

  const missed = () =>
    Alert.alert('Mark EMI as missed?', `This month's interest (${money(interest)}) will be added to the outstanding amount and the tenure recalculated.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Missed',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            await missEmi(loan, profile);
            onDone && onDone();
          } catch (e) {
            Alert.alert('Error', e.message);
          } finally {
            setBusy(false);
          }
        },
      },
    ]);

  return (
    <View>
      {!compact ? (
        <Text style={{ color: colors.text, marginBottom: 10 }}>
          EMI of <Text style={{ fontWeight: '700' }}>{money(rp.emiAmount)}</Text> was due on <Text style={{ fontWeight: '700' }}>{fmtDate(due)}</Text>. Was it {verb(loan)}?
        </Text>
      ) : null}
      <Input label={`Amount ${loan.type === 'borrowed' ? 'deducted' : 'received'} (₹)`} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
      <Input label="Extra paid towards principal (₹, optional)" value={extra} onChangeText={setExtra} keyboardType="decimal-pad" placeholder="0" />
      <DateField label="Date" value={date} onChange={setDate} />
      <Button title={`Yes, ${loan.type === 'borrowed' ? 'deducted' : 'received'}`} icon="checkmark" loading={busy} onPress={yes} />
      <Button title="Missed this month" variant="outline" icon="close" disabled={busy} onPress={missed} style={{ marginTop: 10 }} />
    </View>
  );
}

// EMI section on the loan screen
export default function EmiPanel({ loan, profile, canEdit, isAdmin }) {
  const rp = loan.repayment;
  const st = loan.emiState;
  const [newRate, setNewRate] = useState(String(loan.rate));
  const [keep, setKeep] = useState('emi');
  const [extraAmt, setExtraAmt] = useState('');
  const [busy, setBusy] = useState(false);
  const active = loan.status === 'active' && st.outstanding > 0;
  const due = active && todayISO() > st.nextDueDate;

  // Preview of a rate change
  const nr = Number(newRate);
  const rateChanged = newRate !== '' && nr >= 0 && nr !== Number(loan.rate);
  const previewTenure = rateChanged ? monthsFor(st.outstanding, nr, rp.emiAmount) : null;
  const previewEmi = rateChanged && st.remainingMonths ? emiFor(st.outstanding, nr, st.remainingMonths) : null;

  const saveRate = () => {
    if (keep === 'emi' && !Number.isFinite(previewTenure))
      return Alert.alert('EMI too low', `At ${nr}% the current EMI doesn't cover the interest. Choose "Keep tenure, change EMI".`);
    Alert.alert(
      'Change interest rate?',
      `${loan.rate}% → ${nr}%\n` + (keep === 'emi' ? `EMI stays ${money(rp.emiAmount)}; tenure becomes ${previewTenure} months.` : `Tenure stays ${st.remainingMonths} months; EMI becomes ${money(previewEmi)}.`),
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Change',
          onPress: async () => {
            setBusy(true);
            try {
              await changeEmiRate(loan, profile, nr, keep);
            } catch (e) {
              Alert.alert('Error', e.message);
            } finally {
              setBusy(false);
            }
          },
        },
      ]
    );
  };

  const saveExtra = async () => {
    const a = Number(extraAmt);
    if (!(a > 0)) return Alert.alert('Amount', 'Enter a valid amount.');
    setBusy(true);
    try {
      await recordExtraPayment(loan, profile, { amount: a, date: todayISO() });
      setExtraAmt('');
    } catch (e) {
      Alert.alert('Error', e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View>
      <Card>
        <View style={[ui.row, { marginBottom: 6 }]}>
          <Ionicons name="calendar" size={20} color={colors.primary} style={{ marginRight: 8 }} />
          <Title style={{ marginTop: 0, marginBottom: 0, flex: 1 }}>Monthly EMI</Title>
          <Text style={{ fontWeight: '800', color: colors.text, fontSize: 16 }}>{money(rp.emiAmount)}</Text>
        </View>
        <Field label="Interest" value={`${loan.rate}% per year (reducing balance)`} />
        <Field label="EMI date" value={`Day ${rp.emiDay} of every month · next ${active ? fmtDate(st.nextDueDate) : '—'}`} />
        <Field label="Outstanding principal" value={money(st.outstanding)} />
        <Field label="Remaining tenure" value={active ? (st.remainingMonths ? `${st.remainingMonths} months (of ${rp.tenureMonths})` : 'EMI does not cover interest') : 'Repaid'} />
        <Field label="EMIs recorded" value={String(st.paidCount || 0)} />
        {rp.accountNumber ? <Field label="Account number" value={rp.accountNumber} /> : null}
      </Card>

      {canEdit && due ? (
        <Card style={{ padding: 18, backgroundColor: '#FFF8E1', borderColor: '#FFE082' }}>
          <Title style={{ marginTop: 0 }}>EMI check</Title>
          <EmiConfirm loan={loan} profile={profile} />
        </Card>
      ) : null}

      {canEdit && active ? (
        <Card style={{ padding: 18 }}>
          <Title style={{ marginTop: 0 }}>Extra payment</Title>
          <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 8 }}>Paid extra towards principal? The EMI stays the same and the tenure reduces.</Text>
          <Input label="Amount (₹)" value={extraAmt} onChangeText={setExtraAmt} keyboardType="decimal-pad" />
          <Button small title="Record extra payment" icon="add" loading={busy} onPress={saveExtra} style={{ alignSelf: 'flex-start' }} />
        </Card>
      ) : null}

      {isAdmin && active ? (
        <Card style={{ padding: 18 }}>
          <Title style={{ marginTop: 0 }}>Change interest rate</Title>
          <Input label="New rate (% per year)" value={newRate} onChangeText={setNewRate} keyboardType="decimal-pad" />
          <Chips
            options={[
              { key: 'emi', label: 'Keep EMI, change tenure' },
              { key: 'tenure', label: 'Keep tenure, change EMI' },
            ]}
            value={keep}
            onChange={setKeep}
            scroll={false}
          />
          {rateChanged ? (
            <Text style={{ color: colors.primaryDark, marginBottom: 10 }}>
              {keep === 'emi'
                ? Number.isFinite(previewTenure)
                  ? `New tenure: ${previewTenure} months (now ${st.remainingMonths ?? '—'})`
                  : '⚠ The current EMI would not cover the interest at this rate.'
                : `New EMI: ${money(previewEmi)} (now ${money(rp.emiAmount)})`}
            </Text>
          ) : null}
          <Button small title="Update rate" icon="trending-up-outline" loading={busy} disabled={!rateChanged} onPress={saveRate} style={{ alignSelf: 'flex-start' }} />
        </Card>
      ) : null}
    </View>
  );
}
