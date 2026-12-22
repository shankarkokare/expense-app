import React, { useEffect, useState } from 'react';
import { View, Alert } from 'react-native';
import { Text } from '../../i18n/Text';
import { useAuth } from '../../context/AuthContext';
import { useBankTxn, useVendors, useEvents } from '../../hooks';
import { approveBankTxn, rejectBankTxn, updateBankTxn, deleteBankTxn, isDuplicateError } from '../../services/db';
import DateField from '../../components/DateField';
import ExpenseTypeFields, { useTypeLists, typeFieldsError, clearTypeFields } from '../../components/ExpenseTypeFields';
import { Screen, Card, Input, Button, Chips, Label, Badge, Field, Title, Loader, Empty, styles as ui } from '../../components/ui';
import { colors, CATEGORIES, SUBCATEGORIES, PAYMENT_MODES, BANK_TXN_STATUS } from '../../theme';
import { money, fmtDate, fmtDateTime, isISODate } from '../../utils/format';

const MODES = [...new Set(['UPI', 'Card', 'ATM', 'NEFT', 'IMPS', 'Bank', ...PAYMENT_MODES])].map((m) => ({ key: m, label: m }));

export default function BankTxnReview({ route, navigation }) {
  const { id } = route.params;
  const { profile } = useAuth();
  const t = useBankTxn(id);
  const vendors = useVendors();
  const typeLists = useTypeLists();
  const events = useEvents(profile);
  const isAdmin = profile.role === 'admin';
  const [f, setF] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(null); // admin: correcting the transaction itself

  // Prefill the editable expense fields from the SMS + suggestion
  useEffect(() => {
    if (t && !f) {
      setF({
        title: t.suggested?.title || t.merchant,
        amount: String(t.amount),
        category: t.suggested?.category || 'other',
        subType: t.suggested?.subType || null,
        subTypeLabel: null,
        childId: null,
        childName: '',
        fertilizerId: null,
        fertilizerName: null,
        merchant: t.merchant,
        vendor: null,
        event: null,
        expenseDate: t.date,
        mode: t.mode,
        description: '',
        note: '',
      });
    }
  }, [t, f]);

  if (t === null || !vendors || (t && !f)) return <Loader />;
  if (t === false) return <Screen><Empty text="Transaction not found." /></Screen>;

  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v }));
  const canReview = isAdmin && t.status === 'pending';
  const catVendors = vendors.filter((v) => v.active && (v.categories || []).includes(f.category));

  const approve = () => {
    const amt = Number(f.amount);
    if (!f.title.trim()) return Alert.alert('Title', 'Enter what the expense is for.');
    if (!amt || amt <= 0) return Alert.alert('Amount', 'Enter a valid amount.');
    if (!isISODate(f.expenseDate)) return Alert.alert('Date', 'Use format YYYY-MM-DD.');
    const typeErr = typeFieldsError(f, typeLists);
    if (typeErr) return Alert.alert('Missing detail', typeErr);
    Alert.alert('Approve & add expense?', `${money(amt)} · ${CATEGORIES.find((c) => c.key === f.category).label}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Approve',
        onPress: async () => {
          setBusy(true);
          try {
            const expenseId = await approveBankTxn(profile, t, f);
            navigation.replace('ExpenseDetail', { id: expenseId });
          } catch (e) {
            Alert.alert(isDuplicateError(e) ? 'Expense already exists' : 'Error', isDuplicateError(e) ? `${e.message} If this SMS is the payment for that expense, reject it here as a duplicate.` : e.message);
            setBusy(false);
          }
        },
      },
    ]);
  };

  const reject = () => {
    if (!reason.trim()) return Alert.alert('Reason', 'Enter why this is being rejected (e.g. personal, duplicate, transfer).');
    setBusy(true);
    rejectBankTxn(profile, t.id, reason)
      .then(() => navigation.goBack())
      .catch((e) => {
        Alert.alert('Error', e.message);
        setBusy(false);
      });
  };

  const startEdit = () =>
    setEdit({ amount: String(t.amount), merchant: t.merchant || '', bank: t.bank || '', account: t.account || '', mode: t.mode || 'UPI', ref: t.ref || '', date: t.date });
  const saveEdit = async (reopen) => {
    if (!(Number(edit.amount) > 0)) return Alert.alert('Amount', 'Enter a valid amount.');
    if (!isISODate(edit.date)) return Alert.alert('Date', 'Choose the transaction date.');
    setBusy(true);
    try {
      await updateBankTxn(profile, t, edit, { reopen });
      setEdit(null);
      setF(null); // refill the expense form from the corrected values
    } catch (e) {
      Alert.alert('Error', e.message);
    } finally {
      setBusy(false);
    }
  };
  const remove = () =>
    Alert.alert(
      'Delete this bank transaction?',
      `${money(t.amount)} · ${t.merchant}\nThe record is removed permanently.` +
        (t.status === 'approved' && t.expenseId ? ' The expense already created from it is kept; delete that separately if needed.' : '') +
        (t.status === 'linked' ? ' The expense it was linked to is not changed.' : ''),
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            try {
              await deleteBankTxn(t.id);
              navigation.goBack();
            } catch (e) {
              Alert.alert('Error', e.message);
              setBusy(false);
            }
          },
        },
      ]
    );

  return (
    <Screen narrow>
      <Card>
        <View style={[ui.row, { justifyContent: 'space-between' }]}>
          <Text style={{ fontSize: 22, fontWeight: '800', color: colors.danger }}>-{money(t.amount)}</Text>
          <Badge meta={BANK_TXN_STATUS[t.status]} />
        </View>
        <Field label="Paid to (from SMS)" value={t.merchant} />
        <Field label="Bank" value={`${t.bank}${t.account ? ' · A/c ··' + t.account : ''} · ${t.mode}${t.ref ? ' · Ref ' + t.ref : ''}`} />
        <Field label="Date" value={fmtDate(t.date)} />
        <Field label="Received on" value={`${t.createdByName}'s phone · ${t.source === 'paste' ? 'pasted' : 'auto-read'} · ${fmtDateTime(t.createdAt)}`} />
        <View style={{ backgroundColor: colors.bg, borderRadius: 10, padding: 10, marginTop: 10 }}>
          <Text style={{ color: colors.muted, fontSize: 11, marginBottom: 4 }}>ORIGINAL SMS {t.sender ? `· ${t.sender}` : ''}</Text>
          <Text style={{ color: colors.text, fontSize: 13, lineHeight: 19 }}>{t.body}</Text>
        </View>
        {t.status === 'rejected' ? <Field label="Rejected" value={`${t.reviewedByName}: ${t.rejectReason}`} /> : null}
        {t.editedByName ? <Field label="Corrected by" value={`${t.editedByName} · ${fmtDateTime(t.editedAt)}`} /> : null}
      </Card>

      {isAdmin && edit ? (
        <Card style={{ padding: 18 }}>
          <Title style={{ marginTop: 0 }}>Correct transaction</Title>
          <Input label="Amount (₹)" value={edit.amount} onChangeText={(v) => setEdit((x) => ({ ...x, amount: v }))} keyboardType="decimal-pad" />
          <Input label="Paid to" value={edit.merchant} onChangeText={(v) => setEdit((x) => ({ ...x, merchant: v }))} />
          <DateField label="Date" value={edit.date} onChange={(v) => setEdit((x) => ({ ...x, date: v }))} />
          <View style={ui.row}>
            <View style={{ flex: 1, marginRight: 6 }}>
              <Input label="Bank" value={edit.bank} onChangeText={(v) => setEdit((x) => ({ ...x, bank: v }))} />
            </View>
            <View style={{ flex: 1 }}>
              <Input label="A/c (last digits)" value={edit.account} onChangeText={(v) => setEdit((x) => ({ ...x, account: v }))} />
            </View>
          </View>
          <Input label="Reference / UTR" value={edit.ref} onChangeText={(v) => setEdit((x) => ({ ...x, ref: v }))} autoCapitalize="characters" />
          <Label>Mode</Label>
          <Chips options={MODES} value={edit.mode} onChange={(v) => setEdit((x) => ({ ...x, mode: v }))} />
          <Button title="Save Changes" icon="checkmark" loading={busy} onPress={() => saveEdit(false)} style={{ marginBottom: 8 }} />
          {['rejected', 'linked'].includes(t.status) ? (
            <Button title="Save & Send Back for Review" icon="refresh" variant="outline" disabled={busy} onPress={() => saveEdit(true)} style={{ marginBottom: 8 }} />
          ) : null}
          <Button title="Cancel" variant="light" onPress={() => setEdit(null)} />
        </Card>
      ) : null}
      {isAdmin && !edit ? (
        <View style={[ui.row, { marginBottom: 12 }]}>
          <Button title="Edit" icon="create-outline" variant="outline" onPress={startEdit} disabled={busy} style={{ flex: 1, marginRight: 8 }} />
          <Button title="Delete" icon="trash-outline" variant="danger" onPress={remove} disabled={busy} style={{ flex: 1 }} />
        </View>
      ) : null}

      {t.status === 'approved' && t.expenseId ? (
        <Button title="Open Expense" icon="open-outline" onPress={() => navigation.navigate('ExpenseDetail', { id: t.expenseId })} />
      ) : null}

      {!isAdmin && t.status === 'pending' ? (
        <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 8 }}>Waiting for the admin to review and approve.</Text>
      ) : null}

      {canReview ? (
        <>
          <Card style={{ padding: 18 }}>
            <Title style={{ marginTop: 0 }}>Expense details</Title>
            <Label>Category</Label>
            <Chips options={CATEGORIES} value={f.category} onChange={(c) => setF((s) => ({ ...s, ...clearTypeFields, category: c, vendor: null }))} scroll={false} />
            <ExpenseTypeFields f={f} setF={setF} />

            {(events || []).filter((e) => e.status === 'active').length ? (
              <>
                <Label>Event (optional)</Label>
                <Chips
                  options={[{ key: '__none', label: 'No event' }, ...events.filter((e) => e.status === 'active').map((e) => ({ key: e.id, label: e.name, icon: 'calendar-outline' }))]}
                  value={f.event ? f.event.id : '__none'}
                  onChange={(k) => set('event')(k === '__none' ? null : events.find((e) => e.id === k))}
                  scroll={false}
                />
              </>
            ) : null}
            <Input label="Title" value={f.title} onChangeText={set('title')} />
            <Input label="Amount (₹)" value={f.amount} onChangeText={set('amount')} keyboardType="decimal-pad" />
            <DateField label="Expense date" value={f.expenseDate} onChange={set('expenseDate')} />

            <Label>Vendor (optional: link to an onboarded vendor)</Label>
            {catVendors.length ? (
              <Chips
                options={[{ key: '__none', label: 'None' }, ...catVendors.map((v) => ({ key: v.id, label: v.name }))]}
                value={f.vendor ? f.vendor.id : '__none'}
                onChange={(k) => set('vendor')(k === '__none' ? null : catVendors.find((v) => v.id === k))}
                scroll={false}
              />
            ) : null}
            {!f.vendor ? <Input label="Paid to (name)" value={f.merchant} onChangeText={set('merchant')} /> : null}

            <Label>Payment mode</Label>
            <Chips options={MODES} value={f.mode} onChange={set('mode')} />
            <Input label="Description" value={f.description} onChangeText={set('description')} multiline />
            <Input label="Approval note (optional)" value={f.note} onChangeText={set('note')} />
            <Button title="Approve & Add Expense" icon="checkmark" loading={busy} onPress={approve} />
          </Card>

          <Card style={{ padding: 18 }}>
            <Input label="Reject reason" value={reason} onChangeText={setReason} placeholder="e.g. Personal, duplicate, own transfer" />
            <Button title="Reject" variant="danger" icon="close" disabled={busy} onPress={reject} />
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
