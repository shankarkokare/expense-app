import React, { useState } from 'react';
import { View, TouchableOpacity, Alert } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useBankLoan, useLoanPayments } from '../../hooks';
import { addLoanPayment, deleteLoanPayment, saveBankLoan, deleteBankLoan } from '../../services/plan';
import { Screen, Input, Button, Empty, Loader } from '../../components/ui';
import Sheet from '../../components/Sheet';
import DateField from '../../components/DateField';
import { colors } from '../../theme';
import { money, fmtDate, todayISO } from '../../utils/format';
import { loanType, PAY_KINDS, mask, nextEmi, alertsOf, whenText } from './loanShared';

const shadow = { shadowColor: '#0B3D2A', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2 };

export default function BankLoanDetail({ navigation, route }) {
  const { profile } = useAuth();
  const id = route.params.id;
  const l = useBankLoan(id);
  const pays = useLoanPayments(id);
  const [show, setShow] = useState(false); // full account number
  const [p, setP] = useState(null);
  const [busy, setBusy] = useState(false);
  React.useEffect(() => {
    if (l) navigation.setOptions({ title: l.lender });
  }, [l?.lender]);
  if (l === false) return <Empty text="This loan was deleted." />;
  if (!l || !pays) return <Loader />;
  const t = loanType(l.type);
  const paid = Number(l.loanAmount) ? Math.max(0, Math.min(1, 1 - (Number(l.principalPending) || 0) / Number(l.loanAmount))) : 0;
  const totals = pays.reduce((s, x) => ({ principal: s.principal + (Number(x.principal) || 0), interest: s.interest + (Number(x.interest) || 0) }), { principal: 0, interest: 0 });
  const rows = [
    ['Loan amount', money(l.loanAmount || 0)],
    ['Principal pending', money(l.principalPending || 0)],
    Number(l.emi) ? ['EMI', `${money(l.emi)}${l.emiDay ? ` · every ${l.emiDay}th (next ${fmtDate(nextEmi(l.emiDay))})` : ''}`] : null,
    l.interestRate ? ['Interest rate', `${l.interestRate}% a year`] : null,
    l.interestDate ? ['Interest date', fmtDate(l.interestDate)] : null,
    ['Renewal', l.renewalRequired ? (l.renewalDate ? `Required · ${fmtDate(l.renewalDate)}` : 'Required · date not set') : 'Not required'],
    l.processingFee ? ['Processing fee', money(l.processingFee)] : null,
    l.startDate ? ['Started', fmtDate(l.startDate)] : null,
    l.tenureMonths ? ['Tenure', `${l.tenureMonths} months`] : null,
    l.goldGrams ? ['Gold pledged', `${l.goldGrams} g`] : null,
    l.borrower ? ['Borrower', l.borrower] : null,
    ['Paid so far', `${money(totals.principal)} principal · ${money(totals.interest)} interest`],
  ].filter(Boolean);
  const open = (kind = Number(l.emi) ? 'emi' : 'interest') => setP({ kind, date: todayISO(), amount: kind === 'emi' && l.emi ? String(l.emi) : '', principal: '', interest: '', note: '', nextRenewal: '', nextInterest: '' });
  const savePay = async () => {
    const amt = Number(p.amount);
    if (!(amt > 0)) return Alert.alert('Amount', 'Enter the amount paid.');
    const pr = p.principal === '' ? (p.kind === 'interest' || p.kind === 'renewal' ? 0 : p.interest === '' ? amt : Math.max(0, amt - Number(p.interest))) : Number(p.principal);
    const it = p.interest === '' ? Math.max(0, amt - pr) : Number(p.interest);
    setBusy(true);
    try {
      await addLoanPayment(l, profile, { kind: p.kind, date: p.date, amount: amt, principal: pr, interest: it, note: p.note.trim(), nextRenewal: p.nextRenewal || null, nextInterest: p.nextInterest || null });
      setP(null);
    } catch (e) {
      Alert.alert('Could not save', e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <View style={{ backgroundColor: t.color, borderRadius: 26, padding: 18, marginBottom: 14, overflow: 'hidden' }}>
          <View style={{ position: 'absolute', right: -30, top: -40, width: 120, height: 120, borderRadius: 60, backgroundColor: 'rgba(255,255,255,0.1)' }} />
          <Text style={{ color: 'rgba(255,255,255,0.9)', fontSize: 12 }}>
            {t.label}
            {l.status === 'closed' ? ' · closed' : ''}
          </Text>
          <Text style={{ color: '#fff', fontSize: 30, fontWeight: '800' }}>{money(l.principalPending || 0)}</Text>
          <Text style={{ color: 'rgba(255,255,255,0.9)', fontSize: 12 }}>pending of {money(l.loanAmount || 0)}</Text>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.25)', marginTop: 10, overflow: 'hidden' }}>
            <View style={{ width: `${Math.round(paid * 100)}%`, height: 6, backgroundColor: '#fff' }} />
          </View>
          {l.accountNo ? (
            <TouchableOpacity onPress={() => setShow(!show)} style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10 }}>
              <Text style={{ color: '#fff', fontWeight: '700' }}>A/c {show ? l.accountNo : mask(l.accountNo)}</Text>
              <Ionicons name={show ? 'eye-off-outline' : 'eye-outline'} size={15} color="#fff" style={{ marginLeft: 6 }} />
            </TouchableOpacity>
          ) : null}
        </View>
        {alertsOf(l).map((a) => (
          <View key={a.label} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: a.c + '14', borderRadius: 14, padding: 10, marginBottom: 8 }}>
            <Ionicons name="alarm-outline" size={17} color={a.c} style={{ marginRight: 8 }} />
            <Text style={{ flex: 1, color: a.c, fontWeight: '700' }}>
              {a.label} {whenText(a.n)} · {fmtDate(a.iso)}
            </Text>
          </View>
        ))}
        <View style={[{ backgroundColor: '#fff', borderRadius: 20, paddingHorizontal: 14, marginBottom: 14 }, shadow]}>
          {rows.map(([k, v], i) => (
            <View key={k} style={{ flexDirection: 'row', paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: '#EEF1EF' }}>
              <Text style={{ width: 120, color: colors.muted, fontSize: 13 }}>{k}</Text>
              <Text style={{ flex: 1, color: colors.text, fontWeight: '700', fontSize: 13 }}>{v}</Text>
            </View>
          ))}
        </View>
        {l.note ? <Text style={{ color: colors.text, marginBottom: 14 }}>{l.note}</Text> : null}
        {l.status !== 'closed' ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 }}>
            {PAY_KINDS.filter((k) => k.key !== 'renewal' || l.renewalRequired).map((k) => (
              <TouchableOpacity key={k.key} onPress={() => open(k.key)} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: t.color + '14', borderRadius: 12, paddingHorizontal: 11, paddingVertical: 9, marginRight: 6, marginBottom: 6 }}>
                <Ionicons name="add" size={14} color={t.color} />
                <Text style={{ color: t.color, fontWeight: '800', fontSize: 12, marginLeft: 3 }}>{k.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
        <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text, marginBottom: 8 }}>Payments · {pays.length}</Text>
        {pays.length ? null : <Empty icon="receipt-outline" text="No payments recorded yet." />}
        {[...pays]
          .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
          .map((x) => (
            <TouchableOpacity
              key={x.id}
              onLongPress={() => Alert.alert('Delete this payment?', 'Its principal is added back to the pending amount.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => deleteLoanPayment(l, profile, x) }])}
              style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 16, padding: 12, marginBottom: 6 }}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', color: colors.text }}>
                  {(PAY_KINDS.find((k) => k.key === x.kind) || {}).label || 'Payment'} · {fmtDate(x.date)}
                </Text>
                <Text style={{ fontSize: 11, color: colors.muted }}>
                  principal {money(x.principal || 0)} · interest {money(x.interest || 0)}
                  {x.note ? ' · ' + x.note : ''}
                </Text>
              </View>
              <Text style={{ fontWeight: '800', color: colors.text }}>{money(x.amount)}</Text>
            </TouchableOpacity>
          ))}
        {pays.length ? <Text style={{ fontSize: 11, color: colors.muted, marginBottom: 10 }}>Long-press a payment to delete it.</Text> : null}
        <View style={{ flexDirection: 'row', marginTop: 10 }}>
          <Button title="Edit" variant="outline" icon="create-outline" onPress={() => navigation.navigate('BankLoanForm', { loan: l })} style={{ flex: 1, marginRight: 8 }} />
          <Button title={l.status === 'closed' ? 'Reopen' : 'Close loan'} variant="light" icon={l.status === 'closed' ? 'refresh' : 'checkmark-done'} onPress={() => saveBankLoan(l.id, profile, { status: l.status === 'closed' ? 'active' : 'closed' })} style={{ flex: 1 }} />
        </View>
        <Button title="Delete loan" variant="danger" icon="trash-outline" onPress={() => Alert.alert(`Delete ${l.lender} loan?`, 'Payments recorded for it stay hidden with it.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => deleteBankLoan(l.id).then(() => navigation.goBack()) }])} style={{ marginTop: 10 }} />
      </Screen>

      <Sheet visible={!!p} onClose={() => setP(null)} title={p ? `Record ${(PAY_KINDS.find((k) => k.key === p.kind) || {}).label}` : ''} footer={<Button title="Save payment" loading={busy} onPress={savePay} />}>
        {p ? (
          <>
            <DateField label="Paid on" value={p.date} onChange={(v) => setP({ ...p, date: v })} />
            <Input label="Amount paid (₹)" value={p.amount} onChangeText={(v) => setP({ ...p, amount: v })} keyboardType="decimal-pad" />
            <View style={{ flexDirection: 'row' }}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Input label="Principal part" value={p.principal} onChangeText={(v) => setP({ ...p, principal: v })} keyboardType="decimal-pad" placeholder={p.kind === 'interest' || p.kind === 'renewal' ? '0' : 'auto'} />
              </View>
              <View style={{ flex: 1 }}>
                <Input label="Interest part" value={p.interest} onChangeText={(v) => setP({ ...p, interest: v })} keyboardType="decimal-pad" placeholder="auto" />
              </View>
            </View>
            <Text style={{ fontSize: 11, color: colors.muted, marginTop: -6, marginBottom: 12 }}>The principal part is taken off the pending amount. Leave one blank and it is worked out from the other.</Text>
            {p.kind === 'renewal' ? <DateField label="Next renewal date" value={p.nextRenewal} onChange={(v) => setP({ ...p, nextRenewal: v })} optional /> : null}
            {p.kind === 'interest' ? <DateField label="Next interest date" value={p.nextInterest} onChange={(v) => setP({ ...p, nextInterest: v })} optional /> : null}
            <Input label="Note" value={p.note} onChangeText={(v) => setP({ ...p, note: v })} placeholder="e.g. UTR, receipt no." />
          </>
        ) : null}
      </Sheet>
    </View>
  );
}
