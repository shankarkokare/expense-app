import React, { useEffect, useState } from 'react';
import { View, Alert } from 'react-native';
import { Text } from '../i18n/Text';
import { useVendor } from '../hooks';
import * as api from '../services/db';
import PayButtons from './PayButtons';
import { FundSourceSelect } from './FundSource';
import { Card, Title, Label, Chips, Input, Button } from './ui';
import { colors, PAYMENT_MODES } from '../theme';
import { money } from '../utils/format';

export const PAY_KINDS = [
  { key: 'full', label: 'Full payment', icon: 'checkmark-done-outline' },
  { key: 'part', label: 'Part payment', icon: 'pie-chart-outline' },
];

// What is still to be paid on an expense
export const balanceOf = (e) => (Number(e.amount) > 0 ? Math.max(0, Math.round((Number(e.amount) - (e.status === 'partial' ? Number(e.paidAmount || 0) : 0)) * 100) / 100) : 0);

// Record a vendor payment (full or part) with an optional source of funds.
// Used by the assigned supervisor, and by the admin for expenses they pay themselves.
export default function ExpensePayCard({ expense: e, profile, title, intro, onDone }) {
  const vendor = useVendor(e.vendorId);
  const balance = balanceOf(e);
  const partial = e.status === 'partial';
  const [kind, setKind] = useState('full');
  const [paid, setPaid] = useState(balance ? String(balance) : '');
  const [mode, setMode] = useState('UPI');
  const [ref, setRef] = useState('');
  const [note, setNote] = useState('');
  const [source, setSource] = useState(null);
  const [linkTxn, setLinkTxn] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setPaid(kind === 'full' && balance ? String(balance) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, balance]);

  const record = async ({ amt, m, rf, txnId, part, closeShort }) => {
    // a "part" payment that covers the whole balance closes the expense
    const final = !part && (kind === 'full' || (balance > 0 && amt >= balance - 0.5));
    setBusy(true);
    try {
      const r = await api.recordExpensePayment(e, profile, { amount: amt, mode: m, ref: rf, note, final, source, closeShort });
      if (txnId) await api.linkBankTxn(txnId, e.id, profile).catch(() => {});
      setNote('');
      setSource(null);
      Alert.alert(
        'Payment recorded',
        r.status === 'partial'
          ? `${money(amt)} paid. ${money(r.balance)} is still pending.`
          : r.status === 'processed'
          ? 'Fully paid. Admin will settle with you.'
          : r.status === 'settled'
          ? 'Fully paid and deducted from your advance fund.'
          : 'Fully paid.'
      );
      if (onDone) onDone(r);
    } catch (err) {
      Alert.alert('Error', err.message);
    } finally {
      setBusy(false);
    }
  };

  const submit = () => {
    const amt = Number(paid);
    if (!(amt > 0)) return Alert.alert('Amount', kind === 'part' ? 'Enter the amount paid now.' : 'Enter the amount paid to the vendor.');
    if (kind === 'part' && !(Number(e.amount) > 0)) return Alert.alert('Part payment', 'This expense has no total amount yet, so record it as a full payment.');
    // "Full" but less than the balance: keep the rest pending (default) or close and waive it
    if (kind === 'full' && balance > 0 && amt < balance - 0.5)
      return Alert.alert('Less than the amount due', `${money(amt)} entered, but ${money(balance)} is due. ${money(balance - amt)} would still be unpaid.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: `Keep ${money(balance - amt)} pending`, onPress: () => record({ amt, m: mode, rf: ref, txnId: linkTxn, part: true }) },
        { text: 'Close, rest waived', style: 'destructive', onPress: () => record({ amt, m: mode, rf: ref, txnId: linkTxn, closeShort: true }) },
      ]);
    record({ amt, m: mode, rf: ref, txnId: linkTxn });
  };

  return (
    <Card style={{ padding: 18 }}>
      <Title style={{ marginTop: 0 }}>{title || (partial ? 'Record next payment' : 'Record vendor payment')}</Title>
      {intro ? <Text style={{ color: colors.muted, marginBottom: 10 }}>{intro}</Text> : null}
      {partial ? (
        <View style={{ backgroundColor: '#FFF3E0', borderRadius: 10, padding: 10, marginBottom: 12 }}>
          <Text style={{ color: '#E65100', fontWeight: '700' }}>
            Paid {money(e.paidAmount)} of {money(e.amount)} · {money(balance)} pending
          </Text>
        </View>
      ) : null}

      <Chips options={PAY_KINDS} value={kind} onChange={setKind} scroll={false} />

      <PayButtons
        amount={Number(paid) || balance || e.amount}
        vendor={vendor || { name: e.vendorName }}
        note={e.title}
        refCode={e.orderCode || 'EXP-' + e.id.slice(0, 6).toUpperCase()}
        profile={profile}
        onResult={(r) => {
          setPaid(String(r.amount));
          setMode(r.mode);
          setRef(r.ref || '');
          setLinkTxn(r.bankTxnId || null);
          const go = () => record({ amt: r.amount, m: r.mode, rf: r.ref || '', txnId: r.bankTxnId || null });
          if (r.auto) go();
          else
            Alert.alert('Record this payment?', `${money(r.amount)} · ${r.mode}${r.ref ? ' · Ref ' + r.ref : ''}`, [
              { text: 'Edit first', style: 'cancel' },
              { text: 'Record', onPress: go },
            ]);
        }}
      />
      <Text style={{ color: colors.muted, fontSize: 12, marginBottom: 10 }}>Or enter the payment details yourself:</Text>
      <Input
        label={kind === 'part' ? 'Amount paid now (₹)' : 'Amount paid (₹)'}
        value={paid}
        onChangeText={setPaid}
        keyboardType="decimal-pad"
        placeholder={kind === 'part' && balance ? `up to ${balance}` : ''}
      />
      {kind === 'part' && Number(paid) > 0 && balance ? (
        <Text style={{ color: '#E65100', marginTop: -6, marginBottom: 10 }}>
          {Number(paid) >= balance ? 'Covers the full balance: it will be marked fully paid.' : `${money(balance - Number(paid))} will stay pending.`}
        </Text>
      ) : null}
      <Label>Payment mode</Label>
      <Chips options={[...new Set([...PAYMENT_MODES, 'UPI (PhonePe)'])].map((m) => ({ key: m, label: m }))} value={mode} onChange={setMode} scroll={false} />
      <Input label="Transaction / UPI reference" value={ref} onChangeText={setRef} />
      <FundSourceSelect profile={profile} value={source} onChange={setSource} />
      <Input label="Note" value={note} onChangeText={setNote} multiline />
      <Button title={kind === 'part' ? 'Record Part Payment' : 'Mark as Paid'} icon="checkmark-done" loading={busy} onPress={submit} />
    </Card>
  );
}
