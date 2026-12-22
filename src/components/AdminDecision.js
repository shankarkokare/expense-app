import React, { useEffect, useState } from 'react';
import { View, Alert } from 'react-native';
import { Text } from '../i18n/Text';
import { useUsers, useExpenses, useFundTxns, useVendor } from '../hooks';
import PayButtons from './PayButtons';
import { FundSourceSelect } from './FundSource';
import { PAY_KINDS } from './ExpensePayCard';
import * as api from '../services/db';
import { Card, Title, Label, Chips, Input, Button, styles as ui } from './ui';
import Select from './Select';
import { colors, PAYMENT_MODES } from '../theme';
import { money } from '../utils/format';
import { fundSummary } from '../utils/funds';

// Admin's choices on a pending / needs-info request:
//   • Assign to a supervisor → settlement: Pre-fund (from their advance; only if enough is available) or Post-fund (reimburse later)
//   • Process it myself      → approve and mark paid directly
//   • Reject / Need more info
export default function AdminDecision({ expense: e, profile }) {
  const users = useUsers();
  const expenses = useExpenses(profile);
  const txns = useFundTxns(profile);

  const [how, setHow] = useState('assign');
  const [supId, setSupId] = useState(null);
  const [funding, setFunding] = useState('postfund');
  const [note, setNote] = useState('');
  const [paid, setPaid] = useState(String(e.amount));
  const [payMode, setPayMode] = useState('UPI');
  const [ref, setRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [linkTxn, setLinkTxn] = useState(null);
  const [kind, setKind] = useState('full'); // full or part payment
  const [source, setSource] = useState(null); // optional source of funds
  const vendor = useVendor(e.vendorId);

  const supervisors = (users || [])
    .filter((u) => u.role === 'supervisor' && u.status === 'approved')
    .map((s) => ({ ...s, f: fundSummary(s.id, txns || [], expenses || []) }));
  const sup = supervisors.find((s) => s.id === supId);
  const amount = Number(e.amount || 0);
  const canPrefund = !!sup && sup.f.available >= amount;

  // Default to pre-fund when the chosen supervisor has enough advance; never allow it otherwise
  useEffect(() => {
    if (!sup) return;
    setFunding(sup.f.available >= amount ? 'prefund' : 'postfund');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supId, sup?.f.available]);

  const run = async (fn, msg) => {
    setBusy(true);
    try {
      await fn();
      if (msg) Alert.alert('Done', msg);
    } catch (err) {
      Alert.alert('Error', err.message);
    } finally {
      setBusy(false);
    }
  };

  const approveAssign = () => {
    if (!sup) return Alert.alert('Supervisor', 'Choose a supervisor to process this expense.');
    const mode = canPrefund ? funding : 'postfund';
    run(
      () => api.approveExpense(e.id, profile, sup, note, mode),
      mode === 'prefund'
        ? `Approved. ${sup.name} will pay from the advance (${money(sup.f.available - amount)} left after this).`
        : `Approved and sent to ${sup.name}. You'll reimburse them after payment (Settlements).`
    );
  };

  const approveSelf = () => {
    const a = Number(paid);
    if (!(a > 0)) return Alert.alert('Amount', 'Enter the amount you paid.');
    if (kind === 'part' && !(amount > 0)) return Alert.alert('Part payment', 'This request has no total amount yet, so record it as a full payment.');
    const short = amount > 0 && a < amount - 0.5;
    if (short)
      return Alert.alert('Less than the expense amount', `You paid ${money(a)} of ${money(amount)} to ${e.vendorName} by ${payMode}. ${money(amount - a)} is still unpaid.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: `Keep ${money(amount - a)} pending`, onPress: () => recordSelf({ amt: a, m: payMode, rf: ref, txnId: linkTxn, part: true }) },
        { text: 'Close, rest waived', style: 'destructive', onPress: () => recordSelf({ amt: a, m: payMode, rf: ref, txnId: linkTxn, closeShort: true }) },
      ]);
    Alert.alert('Approve & mark paid?', `You paid ${money(a)} to ${e.vendorName} by ${payMode}.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Confirm', onPress: () => recordSelf({ amt: a, m: payMode, rf: ref, txnId: linkTxn }) },
    ]);
  };

  // Admin pays personally (and links the bank SMS debit, if one was picked)
  const recordSelf = ({ amt, m, rf, txnId, part, closeShort }) =>
    run(async () => {
      const final = !part && (!(amount > 0) || amt >= amount - 0.5 || closeShort);
      await api.recordExpensePayment(e, profile, { amount: amt, mode: m, ref: rf, note, final, source, closeShort });
      if (txnId) await api.linkBankTxn(txnId, e.id, profile).catch(() => {});
    }, amt < amount - 0.5 && !closeShort ? `Approved. ${money(amt)} paid, ${money(amount - amt)} pending (Partial Paid).` : 'Approved and marked as paid.');

  return (
    <Card style={{ padding: 18 }}>
      <Title style={{ marginTop: 0 }}>Admin decision</Title>
      {e.status === 'info_requested' ? (
        <Text style={{ color: '#E67E22', marginBottom: 10 }}>Waiting for {e.requestedByName} to reply. You can still decide now.</Text>
      ) : null}

      <Label>Who will process it?</Label>
      <Chips
        options={[
          { key: 'assign', label: 'Assign to supervisor', icon: 'people-outline' },
          { key: 'self', label: "I'll process it myself", icon: 'person-outline' },
        ]}
        value={how}
        onChange={setHow}
        scroll={false}
      />

      {how === 'assign' ? (
        <>
          {supervisors.length ? (
            <Select
              label="Supervisor"
              value={supId}
              options={supervisors.map((s) => ({ key: s.id, label: s.name, sub: `Available advance ${money(s.f.available)}`, icon: 'person-outline' }))}
              onChange={setSupId}
              placeholder="Select supervisor"
            />
          ) : (
            <Text style={{ color: colors.danger, marginBottom: 12 }}>No active supervisors. Approve a supervisor first, or process it yourself.</Text>
          )}

          {sup ? (
            <>
              <Label>Settlement</Label>
              <Chips
                options={[
                  ...(canPrefund ? [{ key: 'prefund', label: 'Pre-fund (from advance)', icon: 'wallet-outline' }] : []),
                  { key: 'postfund', label: 'Post-fund (reimburse later)', icon: 'time-outline' },
                ]}
                value={canPrefund ? funding : 'postfund'}
                onChange={setFunding}
                scroll={false}
              />
              <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 12 }}>
                {canPrefund
                  ? funding === 'prefund'
                    ? `${sup.name} pays from the ${money(sup.f.available)} advance available. No reimbursement needed afterwards.`
                    : `${sup.name} pays first; you reimburse them from Settlements.`
                  : `${sup.name} has only ${money(Math.max(0, sup.f.available))} available advance (needs ${money(amount)}), so pre-fund isn't possible. Give funds from More → Supervisor funds.`}
              </Text>
            </>
          ) : null}
        </>
      ) : (
        <>
          <Chips options={PAY_KINDS} value={kind} onChange={(k) => { setKind(k); setPaid(k === 'full' ? String(e.amount) : ''); }} scroll={false} />
          <PayButtons
            amount={Number(paid) || e.amount}
            vendor={vendor || { name: e.vendorName }}
            note={e.title}
            refCode={e.orderCode || 'EXP-' + e.id.slice(0, 6).toUpperCase()}
            profile={profile}
            onResult={(r) => {
              setPaid(String(r.amount));
              setPayMode(r.mode);
              setRef(r.ref || '');
              setLinkTxn(r.bankTxnId || null);
              const go = () => recordSelf({ amt: r.amount, m: r.mode, rf: r.ref || '', txnId: r.bankTxnId || null });
              if (r.auto) go();
              else
                Alert.alert('Approve & record this payment?', `${money(r.amount)} · ${r.mode}${r.ref ? ' · Ref ' + r.ref : ''}`, [
                  { text: 'Edit first', style: 'cancel' },
                  { text: 'Approve & record', onPress: go },
                ]);
            }}
          />
          <Text style={{ color: colors.muted, fontSize: 12, marginBottom: 10 }}>Or enter the payment details yourself:</Text>
          <Input label={kind === 'part' ? 'Amount paid now (₹)' : 'Amount paid (₹)'} value={paid} onChangeText={setPaid} keyboardType="decimal-pad" />
          <Label>Paid by</Label>
          <Chips options={[...new Set([...PAYMENT_MODES, 'UPI (PhonePe)'])].map((m) => ({ key: m, label: m }))} value={payMode} onChange={setPayMode} scroll={false} />
          <Input label="Transaction / bill no. (optional)" value={ref} onChangeText={setRef} />
          <FundSourceSelect profile={profile} value={source} onChange={setSource} />
        </>
      )}

      <Input label="Note (required to reject or ask for info)" value={note} onChangeText={setNote} multiline placeholder="e.g. Please attach the bill / confirm the quantity" />

      <View style={ui.row}>
        <Button
          title={how === 'self' ? (kind === 'part' ? 'Approve & Record Part' : 'Approve & Mark Paid') : 'Approve'}
          icon="checkmark"
          style={{ flex: 1, marginRight: 8 }}
          loading={busy}
          disabled={how === 'assign' && !sup}
          onPress={how === 'self' ? approveSelf : approveAssign}
        />
        <Button
          title="Reject"
          icon="close"
          variant="danger"
          style={{ flex: 1 }}
          disabled={busy}
          onPress={() => (note.trim() ? run(() => api.rejectExpense(e, profile, note)) : Alert.alert('Reason needed', 'Enter a note explaining the rejection.'))}
        />
      </View>
      {e.status === 'pending' ? (
        <Button
          title="Need More Info"
          icon="help-circle-outline"
          variant="outline"
          style={{ marginTop: 10 }}
          disabled={busy}
          onPress={() =>
            note.trim()
              ? run(() => api.requestExpenseInfo(e.id, profile, note), `Sent back to ${e.requestedByName} for more information.`)
              : Alert.alert('What do you need?', 'Write in the note what information is required.')
          }
        />
      ) : null}
    </Card>
  );
}
