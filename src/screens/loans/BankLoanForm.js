import React, { useState } from 'react';
import { View, TouchableOpacity, Alert, Switch } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { saveBankLoan } from '../../services/plan';
import { Screen, Input, Button } from '../../components/ui';
import DateField from '../../components/DateField';
import { colors } from '../../theme';
import { LOAN_TYPES } from './loanShared';

const S = (v) => (v == null || v === '' ? '' : String(v));

// New / edit bank loan
export default function BankLoanForm({ navigation, route }) {
  const { profile } = useAuth();
  const l = route.params?.loan || null;
  const [f, setF] = useState({
    type: l ? l.type : route.params?.type || 'gold',
    lender: l ? l.lender : '',
    accountNo: l ? S(l.accountNo) : '',
    borrower: l ? S(l.borrower) : profile.name,
    loanAmount: l ? S(l.loanAmount) : '',
    principalPending: l ? S(l.principalPending) : '',
    emi: l ? S(l.emi) : '',
    emiDay: l ? S(l.emiDay) : '',
    interestRate: l ? S(l.interestRate) : '',
    interestDate: l ? S(l.interestDate) : '',
    renewalRequired: l ? !!l.renewalRequired : (route.params?.type || 'gold') === 'gold',
    renewalDate: l ? S(l.renewalDate) : '',
    processingFee: l ? S(l.processingFee) : '',
    startDate: l ? S(l.startDate) : '',
    tenureMonths: l ? S(l.tenureMonths) : '',
    goldGrams: l ? S(l.goldGrams) : '',
    note: l ? S(l.note) : '',
  });
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v }));
  const gold = f.type === 'gold';
  const save = async () => {
    if (!f.lender.trim()) return Alert.alert('Bank', 'Enter the bank or lender name.');
    if (!(Number(f.loanAmount) > 0)) return Alert.alert('Loan amount', 'Enter the loan amount.');
    if (f.emiDay && !(Number(f.emiDay) >= 1 && Number(f.emiDay) <= 31)) return Alert.alert('EMI day', 'EMI day is the day of the month (1–31).');
    const n = (v) => (v === '' ? null : Number(v));
    setBusy(true);
    try {
      await saveBankLoan(l ? l.id : null, profile, {
        type: f.type,
        lender: f.lender.trim(),
        accountNo: f.accountNo.trim(),
        borrower: f.borrower.trim(),
        loanAmount: Number(f.loanAmount),
        principalPending: f.principalPending === '' ? Number(f.loanAmount) : Number(f.principalPending),
        emi: n(f.emi),
        emiDay: n(f.emiDay),
        interestRate: n(f.interestRate),
        interestDate: f.interestDate || null,
        renewalRequired: !!f.renewalRequired,
        renewalDate: f.renewalRequired ? f.renewalDate || null : null,
        processingFee: n(f.processingFee),
        startDate: f.startDate || null,
        tenureMonths: n(f.tenureMonths),
        goldGrams: gold ? n(f.goldGrams) : null,
        note: f.note.trim(),
      });
      navigation.goBack();
    } catch (e) {
      Alert.alert('Could not save', e.message);
    } finally {
      setBusy(false);
    }
  };
  const half = (a, b) => (
    <View style={{ flexDirection: 'row' }}>
      <View style={{ flex: 1, marginRight: 8 }}>{a}</View>
      <View style={{ flex: 1 }}>{b}</View>
    </View>
  );
  return (
    <Screen footer={<Button title={l ? 'Save loan' : 'Add loan'} loading={busy} onPress={save} />}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 }}>
        {LOAN_TYPES.map((t) => {
          const on = f.type === t.key;
          return (
            <TouchableOpacity key={t.key} onPress={() => setF((s) => ({ ...s, type: t.key, renewalRequired: l ? s.renewalRequired : t.key === 'gold' }))} style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 11, paddingVertical: 8, borderRadius: 12, marginRight: 6, marginBottom: 6, backgroundColor: on ? t.color : t.color + '14' }}>
              <Ionicons name={t.icon} size={14} color={on ? '#fff' : t.color} />
              <Text style={{ marginLeft: 5, fontWeight: '700', fontSize: 12, color: on ? '#fff' : t.color }}>{t.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <Input label="Bank / lender *" value={f.lender} onChangeText={set('lender')} placeholder="e.g. SBI, Muthoot Finance" />
      {half(<Input label="Loan account number" value={f.accountNo} onChangeText={set('accountNo')} autoCapitalize="characters" />, <Input label="Borrower" value={f.borrower} onChangeText={set('borrower')} />)}
      {half(<Input label="Loan amount (₹) *" value={f.loanAmount} onChangeText={set('loanAmount')} keyboardType="decimal-pad" />, <Input label="Principal pending (₹)" value={f.principalPending} onChangeText={set('principalPending')} keyboardType="decimal-pad" placeholder="same as loan" />)}
      {half(<Input label="EMI amount (₹)" value={f.emi} onChangeText={set('emi')} keyboardType="decimal-pad" placeholder={gold ? 'often none' : ''} />, <Input label="EMI day of month" value={f.emiDay} onChangeText={set('emiDay')} keyboardType="number-pad" placeholder="e.g. 5" />)}
      {half(<Input label="Interest rate (% a year)" value={f.interestRate} onChangeText={set('interestRate')} keyboardType="decimal-pad" />, <DateField label="Interest date" value={f.interestDate} onChange={set('interestDate')} optional />)}
      {half(<Input label="Processing fee (₹)" value={f.processingFee} onChangeText={set('processingFee')} keyboardType="decimal-pad" />, <Input label="Tenure (months)" value={f.tenureMonths} onChangeText={set('tenureMonths')} keyboardType="number-pad" />)}
      <DateField label="Loan start date" value={f.startDate} onChange={set('startDate')} optional />
      {gold ? <Input label="Gold pledged (grams)" value={f.goldGrams} onChangeText={set('goldGrams')} keyboardType="decimal-pad" /> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 14, padding: 12, marginBottom: 12 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '700', color: colors.text }}>Renewal required</Text>
          <Text style={{ fontSize: 11, color: colors.muted }}>e.g. gold loans renewed every year</Text>
        </View>
        <Switch value={f.renewalRequired} onValueChange={set('renewalRequired')} trackColor={{ true: '#1B7F5A', false: '#D5DBD8' }} thumbColor="#fff" />
      </View>
      {f.renewalRequired ? <DateField label="Renewal date" value={f.renewalDate} onChange={set('renewalDate')} optional /> : null}
      <Input label="Notes" value={f.note} onChangeText={set('note')} multiline />
    </Screen>
  );
}
