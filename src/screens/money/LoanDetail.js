import React, { useLayoutEffect, useState } from 'react';
import { View, Alert, Linking, TouchableOpacity } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useLoan, useFundUses, useUsers } from '../../hooks';
import { addLoanPayment, removeLoanPayment, setLoanStatus, deleteLoan, setLoanAccess } from '../../services/db';
import Select from '../../components/Select';
import { Screen, Card, Field, Title, Input, Button, Badge, Loader, Empty, useLayout, styles as ui } from '../../components/ui';
import { colors, LOAN_COLORS, LOAN_PARTIES } from '../../theme';
import { money, fmtDate, fmtDateTime, todayISO, isISODate, diffDays } from '../../utils/format';
import { computeLoan, rateText } from '../../utils/loan';
import EmiPanel from '../../components/EmiPanel';
import DateField from '../../components/DateField';

export default function LoanDetail({ route, navigation }) {
  const { id } = route.params;
  const { profile } = useAuth();
  const { isTablet } = useLayout();
  const l = useLoan(id);
  const uses = useFundUses(['admin', 'supervisor'].includes(profile.role));
  const isAdmin = profile.role === 'admin';
  const users = useUsers(isAdmin);
  const [interest, setInterest] = useState('');
  const [principal, setPrincipal] = useState('');
  const [utr, setUtr] = useState('');
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [access, setAccess] = useState(null); // admin editing who can record payments

  const canEdit = l && (isAdmin || l.createdBy === profile.id);
  // people the admin granted access to can see the loan and record payments
  const canPay = l && (canEdit || (l.sharedWith || []).includes(profile.id));

  useLayoutEffect(() => {
    navigation.setOptions({
      title: l ? l.partyName : 'Entry',
      headerRight:
        canEdit && l.status === 'active'
          ? () => (
              <TouchableOpacity onPress={() => navigation.navigate('LoanForm', { loan: l })}>
                <Ionicons name="create-outline" size={24} color={colors.primary} />
              </TouchableOpacity>
            )
          : undefined,
    });
  }, [navigation, l, canEdit]);

  if (l === null) return <Loader />;
  if (l === false) return <Screen><Empty text="Entry not found or you don't have access." /></Screen>;

  const c = computeLoan(l);
  const color = LOAN_COLORS[l.type];
  const lent = l.type === 'lent';
  const party = LOAN_PARTIES.find((p) => p.key === l.partyType) || LOAN_PARTIES[2];
  const payments = [...(l.payments || [])].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.at || 0) - (a.at || 0));
  const isEmi = l.interestType === 'emi' && !!l.emiState && !!l.repayment;
  const KIND = { emi: 'EMI', extra: 'Extra payment', missed: 'Missed EMI', rate: 'Rate change' };

  const run = async (fn) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      Alert.alert('Error', e.message);
    } finally {
      setBusy(false);
    }
  };

  const recordPayment = () => {
    const i = Number(interest) || 0;
    const pr = Number(principal) || 0;
    if (i < 0 || pr < 0 || !(i + pr > 0)) return Alert.alert('Amount', 'Enter the interest amount, the principal amount, or both.');
    if (!isISODate(date)) return Alert.alert('Date', 'Choose the payment date.');
    if (date > todayISO()) return Alert.alert('Date', 'The payment date cannot be in the future.');
    const save = () =>
      run(async () => {
        const pay = await addLoanPayment(l, profile, { interest: i, principal: pr, date, utr, note });
        setInterest('');
        setPrincipal('');
        setUtr('');
        setNote('');
        const after = computeLoan({ ...l, payments: [...(l.payments || []), pay] });
        const msg = lent ? `${money(i + pr)} added to Received Funds.` : 'Payment recorded.';
        if (after.outstanding <= 0.5)
          Alert.alert('Fully repaid', `${msg} Nothing is outstanding now. Close this entry?`, [
            { text: 'Later', style: 'cancel' },
            { text: 'Close', onPress: () => setLoanStatus(l.id, 'closed', date) },
          ]);
        else Alert.alert('Payment recorded', msg);
      });
    if (diffDays(l.startDate, date) < 0)
      return Alert.alert('Date before the loan date', `The loan date is ${fmtDate(l.startDate)}. Record this payment on ${fmtDate(date)} anyway?`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Record', onPress: save },
      ]);
    save();
  };

  // Admin: supervisors and users who may see this loan and record payments
  const people = (users || []).filter((u) => u.role !== 'admin' && u.status === 'approved' && u.id !== l.createdBy);
  const saveAccess = () =>
    run(async () => {
      await setLoanAccess(l.id, people.filter((u) => access.includes(u.id)));
      setAccess(null);
    });

  const closeLoan = () =>
    Alert.alert(
      'Close this entry?',
      c.outstanding > 0.5 ? `${money(c.outstanding)} is still outstanding. Close anyway (e.g. settled or waived)?` : 'Mark as fully settled.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Close', onPress: () => run(() => setLoanStatus(l.id, 'closed', todayISO())) },
      ]
    );

  const remove = () =>
    Alert.alert('Delete this entry?', 'This permanently removes the record and its payments.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => run(async () => {
          await deleteLoan(l.id, l);
          navigation.goBack();
        }),
      },
    ]);

  const summary = (
    <View style={{ flex: 1 }}>
      <Card style={{ borderLeftWidth: 4, borderLeftColor: color }}>
        <View style={[ui.row, { justifyContent: 'space-between' }]}>
          <Text style={{ color: colors.muted, fontWeight: '600' }}>
            {lent ? 'You will receive' : 'You need to pay'}
          </Text>
          <Badge
            meta={
              l.status === 'closed'
                ? { label: `Closed ${fmtDate(l.closedOn)}`, color: '#7F8C8D' }
                : c.overdue
                ? { label: `Overdue ${c.overdueDays} days`, color: colors.danger }
                : { label: 'Active', color }
            }
          />
        </View>
        <Text style={{ fontSize: 30, fontWeight: '800', color, marginTop: 4 }}>{money(c.outstanding)}</Text>
        <View style={[ui.row, { marginTop: 10 }]}>
          {[
            ['Principal', c.principal],
            ['Interest', c.interestAccrued],
            [lent ? 'Received' : 'Paid', c.paid],
          ].map(([k, v]) => (
            <View key={k} style={{ flex: 1 }}>
              <Text style={{ color: colors.muted, fontSize: 12 }}>{k}</Text>
              <Text style={{ color: colors.text, fontWeight: '700' }}>{money(v)}</Text>
            </View>
          ))}
        </View>
        {c.interestOutstanding > 0 ? (
          <Text style={{ color: colors.muted, fontSize: 12, marginTop: 8 }}>
            Outstanding = principal {money(c.principalOutstanding)} + unpaid interest {money(c.interestOutstanding)}
          </Text>
        ) : null}
      </Card>

      <Card>
        <Field label={lent ? 'Lent to' : 'Borrowed from'} value={`${l.partyName} · ${party.label}`} />
        <Field label="Interest" value={rateText(l)} />
        <Field label={lent ? 'Given on' : 'Taken on'} value={`${fmtDate(l.startDate)} · ${c.days} days ago`} />
        <Field label="Due date" value={l.dueDate ? fmtDate(l.dueDate) : 'No fixed date'} />
        {l.notes ? <Field label="Notes" value={l.notes} /> : null}
        {l.type === 'borrowed' ? <Field label="Loan" value={l.isNew ? 'New loan · added to Received Funds' : 'Past loan'} /> : null}
        <Field label="Created by" value={`${l.createdByName} · ${fmtDateTime(l.createdAt)}`} />
        {(l.sharedWith || []).length ? (
          <Field label="Can record payments" value={(l.sharedWith || []).map((id) => (l.sharedNames || {})[id] || 'User').join(', ')} />
        ) : null}
        {l.partyPhone ? (
          <View style={[ui.row, { marginTop: 12 }]}>
            <Button small variant="light" icon="call-outline" title="Call" onPress={() => Linking.openURL(`tel:${l.partyPhone}`)} style={{ marginRight: 8 }} />
            <Button
              small
              variant="light"
              icon="logo-whatsapp"
              title="WhatsApp"
              onPress={() => {
                const d = l.partyPhone.replace(/\D/g, '');
                const ph = d.length === 10 ? `91${d}` : d;
                const msg = lent
                  ? `Hello ${l.partyName}, a gentle reminder: ${money(c.outstanding)} is pending from the amount given on ${fmtDate(l.startDate)}.`
                  : `Hello ${l.partyName}, regarding the amount taken on ${fmtDate(l.startDate)}.`;
                Linking.openURL(`https://wa.me/${ph}?text=${encodeURIComponent(msg)}`);
              }}
            />
          </View>
        ) : null}
      </Card>
    </View>
  );

  // Expenses paid from this loan's money (chosen as source of funds)
  const used = (uses || []).filter((u) => u.loanId === l.id || u.receivedId === `loan_${l.id}`).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const usedTotal = used.reduce((t, u) => t + Number(u.amount || 0), 0);
  const usedCard =
    l.type === 'borrowed' && l.isNew ? (
      <Card>
        <Title style={{ marginTop: 0 }}>Where the loan money was used</Title>
        <Text style={{ color: colors.muted, marginBottom: 6 }}>
          {money(usedTotal)} used · {money(Math.max(0, Number(l.principal) - usedTotal))} not used yet
        </Text>
        {used.length === 0 ? <Text style={{ color: colors.muted, fontSize: 13 }}>Not used yet. Choose this loan as the source of funds when paying an expense.</Text> : null}
        {used.map((u) => (
          <TouchableOpacity key={u.id} onPress={() => navigation.navigate('ExpenseDetail', { id: u.expenseId })} style={[ui.row, { paddingVertical: 6, borderTopWidth: 1, borderTopColor: colors.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '600' }}>{u.expenseTitle}</Text>
              <Text style={{ color: colors.muted, fontSize: 12 }}>
                {fmtDate(u.date)} · by {u.byName}
                {u.eventName ? ` · ${u.eventName}` : ''}
              </Text>
            </View>
            <Text style={{ color: colors.text, fontWeight: '700', marginRight: 4 }}>{money(u.amount)}</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.muted} />
          </TouchableOpacity>
        ))}
      </Card>
    ) : null;

  const side = (
    <View style={{ flex: 1 }}>
      {usedCard}
      {isEmi ? <EmiPanel loan={l} profile={profile} canEdit={canPay} isAdmin={isAdmin} /> : null}
      {canPay && l.status === 'active' && !isEmi ? (
        <Card style={{ padding: 18 }}>
          <Title style={{ marginTop: 0 }}>Record Payment</Title>
          <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 10 }}>
            Due now: interest {money(c.interestOutstanding)} · principal {money(c.principalOutstanding)}
            {c.advanceInterest ? ` · ${money(c.advanceInterest)} interest paid in advance` : ''}
          </Text>
          <View style={ui.row}>
            <View style={{ flex: 1, marginRight: 6 }}>
              <Input label="Interest (₹)" value={interest} onChangeText={setInterest} keyboardType="decimal-pad" placeholder={c.interestOutstanding ? String(c.interestOutstanding) : '0'} />
            </View>
            <View style={{ flex: 1 }}>
              <Input label="Principal (₹)" value={principal} onChangeText={setPrincipal} keyboardType="decimal-pad" placeholder="0" />
            </View>
          </View>
          {(Number(interest) || 0) + (Number(principal) || 0) > 0 ? (
            <Text style={{ color: colors.primaryDark, fontWeight: '700', marginTop: -6, marginBottom: 12 }}>Total {money((Number(interest) || 0) + (Number(principal) || 0))}</Text>
          ) : null}
          <Input label="UTR / reference no. (optional)" value={utr} onChangeText={setUtr} autoCapitalize="characters" placeholder="e.g. 412345678901" />
          <DateField label="Payment date" value={date} onChange={setDate} maximumDate={todayISO()} />
          <Input label="Note (optional)" value={note} onChangeText={setNote} placeholder="e.g. Cash, UPI" />
          {lent ? <Text style={{ color: colors.muted, fontSize: 12, marginBottom: 10 }}>The amount is also added to Received Funds.</Text> : null}
          <Button title="Record Payment" icon="checkmark" loading={busy} onPress={recordPayment} />
        </Card>
      ) : null}

      {isAdmin ? (
        <Card style={{ padding: 18 }}>
          <Title style={{ marginTop: 0 }}>Payment access</Title>
          <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 10 }}>Supervisors and users you choose can see this entry and record its payments.</Text>
          {access ? (
            <>
              <Select
                label="People"
                value={access}
                options={people.map((u) => ({ key: u.id, label: u.name, sub: u.role === 'supervisor' ? 'Supervisor' : 'User', icon: u.role === 'supervisor' ? 'briefcase-outline' : 'person-outline' }))}
                onChange={setAccess}
                multi
                placeholder="Nobody"
                emptyText="No active supervisors or users."
              />
              <View style={ui.row}>
                <Button title="Save" icon="checkmark" loading={busy} onPress={saveAccess} style={{ flex: 1, marginRight: 8 }} />
                <Button title="Cancel" variant="outline" onPress={() => setAccess(null)} style={{ flex: 1 }} />
              </View>
            </>
          ) : (
            <Button
              title={(l.sharedWith || []).length ? `Change access (${(l.sharedWith || []).length})` : 'Grant access'}
              icon="people-outline"
              variant="outline"
              onPress={() => setAccess([...(l.sharedWith || [])])}
            />
          )}
        </Card>
      ) : null}

      <Card>
        <Title style={{ marginTop: 0 }}>Payments ({payments.length})</Title>
        {payments.length === 0 ? <Text style={{ color: colors.muted }}>No payments yet.</Text> : null}
        {payments.map((p) => (
          <View key={p.id} style={[ui.row, { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', color: p.kind === 'missed' ? colors.danger : colors.text }}>
                {p.kind ? `${KIND[p.kind] || p.kind}${p.amount ? ' · ' : ''}` : ''}
                {p.amount ? money(p.amount) : ''}
              </Text>
              {p.kind === 'emi' ? (
                <Text style={{ color: colors.muted, fontSize: 12 }}>
                  Interest {money(p.interestPart)} · principal {money(p.principalPart)}
                </Text>
              ) : null}
              {p.kind === 'missed' ? <Text style={{ color: colors.muted, fontSize: 12 }}>Interest added {money(p.interestAdded)}</Text> : null}
              {p.split ? (
                <Text style={{ color: colors.muted, fontSize: 12 }}>
                  Interest {money(p.interestPart)} · principal {money(p.principalPart)}
                  {p.utr ? ` · UTR ${p.utr}` : ''}
                </Text>
              ) : null}
              <Text style={{ color: colors.muted, fontSize: 12 }}>
                {fmtDate(p.date)} · by {p.byName}
                {p.note ? ` · ${p.note}` : ''}
              </Text>
            </View>
            {canEdit && l.status === 'active' && !p.kind ? (
              <TouchableOpacity
                hitSlop={10}
                onPress={() =>
                  Alert.alert('Remove this payment?', lent && p.split ? 'Its Received Funds entry is removed too.' : '', [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Remove', style: 'destructive', onPress: () => run(() => removeLoanPayment(l.id, p)) },
                  ])
                }
              >
                <Ionicons name="trash-outline" size={20} color={colors.danger} />
              </TouchableOpacity>
            ) : null}
          </View>
        ))}
      </Card>

      {canEdit ? (
        <View>
          {l.status === 'active' ? (
            <Button title="Close Entry" icon="checkmark-done" variant="outline" onPress={closeLoan} disabled={busy} style={{ marginBottom: 10 }} />
          ) : (
            <Button title="Reopen Entry" icon="refresh" variant="outline" onPress={() => run(() => setLoanStatus(l.id, 'active'))} disabled={busy} style={{ marginBottom: 10 }} />
          )}
          <Button title="Delete Entry" icon="trash-outline" variant="danger" onPress={remove} disabled={busy} />
        </View>
      ) : null}
    </View>
  );

  return (
    <Screen>
      {isTablet ? (
        <View style={{ flexDirection: 'row' }}>
          {summary}
          <View style={{ width: 16 }} />
          {side}
        </View>
      ) : (
        <>
          {summary}
          {side}
        </>
      )}
    </Screen>
  );
}
