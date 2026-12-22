import React, { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { Text } from '../../i18n/Text';
import { useAuth } from '../../context/AuthContext';
import { createLoan, updateLoan } from '../../services/db';
import { Screen, Card, Input, Button, Chips, Label } from '../../components/ui';
import { colors, LOAN_TYPES, LOAN_PARTIES, INTEREST_TYPES, RATE_PER } from '../../theme';
import { todayISO, isISODate, diffDays, money } from '../../utils/format';
import { emiFor, monthsFor, firstDueDate } from '../../utils/loan';
import DateField from '../../components/DateField';

// Create or edit a lend / borrow entry
export default function LoanForm({ route, navigation }) {
  const { profile } = useAuth();
  const existing = route.params?.loan;
  const [f, setF] = useState({
    type: existing?.type || route.params?.type || 'lent',
    partyType: existing?.partyType || 'friend',
    partyName: existing?.partyName || '',
    partyPhone: existing?.partyPhone || '',
    principal: existing ? String(existing.principal) : '',
    interestType: existing?.interestType || 'none',
    rate: existing?.rate ? String(existing.rate) : '',
    ratePer: existing?.ratePer || 'month',
    startDate: existing?.startDate || todayISO(),
    dueDate: existing?.dueDate || '',
    notes: existing?.notes || '',
    isNew: existing ? !!existing.isNew : true, // borrowed: new loan = money received now
    // monthly EMI
    repaymentType: existing?.interestType === 'emi' ? 'monthly' : 'onetime',
    annualRate: existing?.repayment?.annualRate != null ? String(existing.repayment.annualRate) : '',
    tenureMonths: existing?.repayment?.tenureMonths ? String(existing.repayment.tenureMonths) : '',
    emiDay: existing?.repayment?.emiDay ? String(existing.repayment.emiDay) : '5',
    firstEmiDate: existing?.repayment?.firstEmiDate || '',
    emiAmount: existing?.repayment?.emiAmount ? String(existing.repayment.emiAmount) : '',
    accountNumber: existing?.repayment?.accountNumber || '',
  });
  const [emiEdited, setEmiEdited] = useState(!!existing?.repayment);
  // Once EMIs are recorded, the schedule is changed from the loan screen (rate change / extra payment)
  const emiLocked = !!existing && existing.interestType === 'emi' && (existing.payments || []).length > 0;
  const monthly = f.repaymentType === 'monthly';
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v }));

  // Banks usually quote yearly rates; private loans usually monthly ("₹2 per ₹100")
  const setPartyType = (p) => setF((s) => ({ ...s, partyType: p, ratePer: existing ? s.ratePer : p === 'bank' ? 'year' : 'month' }));

  const p = Number(f.principal);
  const r = Number(f.rate);
  const preview =
    f.interestType !== 'none' && p > 0 && r > 0
      ? `Interest ≈ ${money(f.ratePer === 'month' ? (p * r) / 100 : (p * r) / 100 / 12)} per month · ${money(f.ratePer === 'month' ? (p * r * 12) / 100 : (p * r) / 100)} per year${f.interestType === 'compound' ? ' (first year, before compounding)' : ''}`
      : '';

  // Auto-fill first EMI date and EMI amount
  useEffect(() => {
    if (!monthly || emiLocked) return;
    const day = Number(f.emiDay);
    if (isISODate(f.startDate) && day >= 1 && day <= 31 && !existing?.repayment) setF((s) => ({ ...s, firstEmiDate: firstDueDate(f.startDate, day) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.startDate, f.emiDay, monthly]);
  const calcEmi = emiFor(Number(f.principal), Number(f.annualRate || 0), Number(f.tenureMonths));
  useEffect(() => {
    if (monthly && !emiEdited && calcEmi) setF((s) => ({ ...s, emiAmount: String(calcEmi) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calcEmi, monthly]);
  const tenureForEmi = monthly ? monthsFor(Number(f.principal), Number(f.annualRate || 0), Number(f.emiAmount)) : 0;

  const save = async () => {
    if (!f.partyName.trim()) return Alert.alert('Name', `Enter the ${f.partyType === 'bank' ? 'bank' : 'person'} name.`);
    if (!p || p <= 0) return Alert.alert('Amount', 'Enter a valid amount.');
    if (!monthly && f.interestType !== 'none' && (!r || r <= 0)) return Alert.alert('Interest rate', 'Enter the interest rate, or choose "No interest".');
    if (monthly && !emiLocked) {
      if (!(Number(f.annualRate) >= 0) || f.annualRate === '') return Alert.alert('Interest rate', 'Enter the yearly interest rate (0 if none).');
      if (!(Number(f.tenureMonths) > 0)) return Alert.alert('Tenure', 'Enter the repayment tenure in months.');
      const d = Number(f.emiDay);
      if (!(d >= 1 && d <= 31)) return Alert.alert('EMI date', 'Enter the day of the month the EMI is deducted (1–31).');
      if (!isISODate(f.firstEmiDate)) return Alert.alert('First EMI date', 'Enter a valid first EMI date (YYYY-MM-DD).');
      if (!(Number(f.emiAmount) > 0)) return Alert.alert('EMI', 'Enter the monthly EMI amount.');
      if (!Number.isFinite(tenureForEmi)) return Alert.alert('EMI too low', 'This EMI does not even cover the monthly interest. Increase it.');
    }
    if (!isISODate(f.startDate)) return Alert.alert('Date', 'Enter a valid date (YYYY-MM-DD).');
    if (f.dueDate && (!isISODate(f.dueDate) || diffDays(f.startDate, f.dueDate) < 0))
      return Alert.alert('Due date', 'Due date must be a valid date on or after the start date, or leave it blank.');
    setBusy(true);
    try {
      if (existing) await updateLoan(existing.id, { ...f, interestType: monthly ? 'emi' : f.interestType === 'emi' ? 'none' : f.interestType }, { resetEmi: !emiLocked, profile });
      else await createLoan(profile, { ...f, interestType: monthly ? 'emi' : f.interestType });
      navigation.goBack();
    } catch (e) {
      Alert.alert('Error', e.message);
      setBusy(false);
    }
  };

  return (
    <Screen narrow>
      <Card style={{ padding: 18 }}>
        <Chips options={LOAN_TYPES} value={f.type} onChange={set('type')} scroll={false} />
        {f.type === 'borrowed' ? (
          <>
            <Label>Is this a new loan?</Label>
            <Chips
              options={[
                { key: 'new', label: 'New loan', icon: 'sparkles-outline' },
                { key: 'past', label: 'Past loan', icon: 'time-outline' },
              ]}
              value={f.isNew ? 'new' : 'past'}
              onChange={(k) => set('isNew')(k === 'new')}
              scroll={false}
            />
            <Text style={{ color: colors.muted, fontSize: 12, marginTop: -4, marginBottom: 12 }}>
              {f.isNew
                ? 'The money is added to Received Funds, so you can choose it as the source of funds when paying expenses.'
                : 'An older loan, recorded only to track repayments. It is not added to Received Funds.'}
            </Text>
          </>
        ) : null}

        <Label>{f.type === 'lent' ? 'Lent to' : 'Borrowed from'}</Label>
        <Chips options={LOAN_PARTIES} value={f.partyType} onChange={setPartyType} scroll={false} />
        <Input
          label={f.partyType === 'bank' ? 'Bank name / loan name *' : 'Person name *'}
          value={f.partyName}
          onChangeText={set('partyName')}
          placeholder={f.partyType === 'bank' ? 'e.g. SBI Crop Loan' : 'e.g. Ravi'}
        />
        <Input label="Phone (optional)" value={f.partyPhone} onChangeText={set('partyPhone')} keyboardType="phone-pad" />
        <Input label="Amount (₹) *" value={f.principal} onChangeText={set('principal')} keyboardType="decimal-pad" editable={!emiLocked} />

        <Label>Repayment</Label>
        <Chips
          options={[
            { key: 'onetime', label: 'One-time / flexible', icon: 'cash-outline' },
            { key: 'monthly', label: 'Monthly EMI', icon: 'calendar-outline' },
          ]}
          value={f.repaymentType}
          onChange={(v) => !emiLocked && set('repaymentType')(v)}
          scroll={false}
        />

        {monthly ? (
          emiLocked ? (
            <Text style={{ color: colors.muted, marginBottom: 12 }}>
              EMIs have been recorded, so the rate, tenure and EMI are changed from the loan screen (Change interest rate / Extra payment). You can still edit the account number, name and notes.
            </Text>
          ) : (
            <>
              <Input label="Interest rate (% per year) *" value={f.annualRate} onChangeText={set('annualRate')} keyboardType="decimal-pad" placeholder="e.g. 9.5  (0 if no interest)" />
              <Input label="Tenure (months) *" value={f.tenureMonths} onChangeText={set('tenureMonths')} keyboardType="number-pad" placeholder="e.g. 60" />
              <Input label="EMI date (day of month) *" value={f.emiDay} onChangeText={set('emiDay')} keyboardType="number-pad" placeholder="e.g. 5" />
              <DateField label="First EMI date *" value={f.firstEmiDate} onChange={set('firstEmiDate')} minimumDate={f.startDate} />
              <Input
                label="Monthly EMI (₹) *"
                value={f.emiAmount}
                onChangeText={(v) => {
                  setEmiEdited(true);
                  set('emiAmount')(v);
                }}
                keyboardType="decimal-pad"
              />
              <Text style={{ color: colors.primaryDark, marginTop: -6, marginBottom: 14 }}>
                {calcEmi ? `Calculated EMI: ${money(calcEmi)}. Change it if your bank's EMI differs.` : 'Enter amount, rate and tenure to calculate the EMI.'}
                {Number(f.emiAmount) > 0 && Number.isFinite(tenureForEmi) && tenureForEmi !== Number(f.tenureMonths) ? `\nWith this EMI it takes ${tenureForEmi} months.` : ''}
                {Number(f.emiAmount) > 0 && !Number.isFinite(tenureForEmi) ? '\n⚠ This EMI is less than the monthly interest.' : ''}
              </Text>
            </>
          )
        ) : (
          <>
            <Label>Interest</Label>
            <Chips options={INTEREST_TYPES} value={f.interestType === 'emi' ? 'none' : f.interestType} onChange={set('interestType')} scroll={false} />
            {f.interestType !== 'none' && f.interestType !== 'emi' ? (
              <>
                <Chips options={RATE_PER} value={f.ratePer} onChange={set('ratePer')} scroll={false} />
                <Input
                  label={`Interest rate (% per ${f.ratePer}) *`}
                  value={f.rate}
                  onChangeText={set('rate')}
                  keyboardType="decimal-pad"
                  placeholder={f.ratePer === 'month' ? 'e.g. 2  (= ₹2 per ₹100 per month)' : 'e.g. 9.5'}
                />
                {preview ? <Text style={{ color: colors.primaryDark, marginTop: -6, marginBottom: 14 }}>{preview}</Text> : null}
              </>
            ) : null}
          </>
        )}
        {monthly ? <Input label="Loan / account number (optional)" value={f.accountNumber} onChangeText={set('accountNumber')} placeholder="e.g. loan a/c or bank a/c the EMI is debited from" /> : null}

        <DateField label={`Date ${f.type === 'lent' ? 'given' : 'taken'} *`} value={f.startDate} onChange={set('startDate')} />
        {!monthly ? (
          <DateField label="Due / repayment date (optional)" value={f.dueDate} onChange={set('dueDate')} optional placeholder="No fixed date" minimumDate={f.startDate} />
        ) : null}
        <Input label="Notes" value={f.notes} onChangeText={set('notes')} multiline placeholder="Purpose, security/collateral, terms…" />
        <Button title={existing ? 'Save Changes' : 'Save Entry'} icon="checkmark" onPress={save} loading={busy} />
      </Card>
    </Screen>
  );
}
