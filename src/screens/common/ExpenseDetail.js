import React, { useEffect, useState } from 'react';
import { View, Alert } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useExpense, useUsers, useVendor } from '../../hooks';
import * as api from '../../services/db';
import { BillPicker, BillGallery } from '../../components/Bills';
import WhatsAppStatus from '../../components/WhatsAppStatus';
import EventLink from '../../components/EventLink';
import CategoryChange from '../../components/CategoryChange';
import InfoReply from '../../components/InfoReply';
import AdminDecision from '../../components/AdminDecision';
import ReviewPaid from '../../components/ReviewPaid';
import ExpensePayCard from '../../components/ExpensePayCard';
import { ExpenseSources } from '../../components/FundSource';
import { Screen, Card, Badge, Field, Title, Input, Button, Chips, Label, Loader, Empty, useLayout, styles as ui } from '../../components/ui';
import { colors, STATUS, PAYMENT_MODES } from '../../theme';
import { money, fmtDate, fmtDateTime, catLabel, expTitle } from '../../utils/format';

export default function ExpenseDetail({ route, navigation }) {
  const { id } = route.params;
  const { profile } = useAuth();
  const { isTablet } = useLayout();
  const e = useExpense(id);
  const isAdmin = profile.role === 'admin';
  const isSup = profile.role === 'supervisor';
  const users = useUsers(isAdmin);
  const vendor = useVendor(e ? e.vendorId : null);

  const [note, setNote] = useState('');
  const [supId, setSupId] = useState(null);
  const [paid, setPaid] = useState('');
  const [mode, setMode] = useState('Cash');
  const [ref, setRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [linkTxn, setLinkTxn] = useState(null); // bank SMS debit picked as the payment
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (e && paid === '') setPaid(String(e.amount));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [e]);

  if (e === null) return <Loader />;
  if (e === false) return <Screen><Empty text="Request not found or you don't have access." /></Screen>;

  const supervisors = (users || []).filter((u) => u.role === 'supervisor' && u.status === 'approved');
  // The requester, or the supervisor who raised it on their behalf
  const isOwner = e.requestedBy === profile.id || e.raisedBy === profile.id;

  // Who may attach bills: admin always; requester unless cancelled/rejected; assigned supervisor once approved
  const canAddBill =
    isAdmin ||
    (isOwner && !['cancelled', 'rejected'].includes(e.status)) ||
    (isSup && e.supervisorId === profile.id && ['approved', 'processing', 'partial', 'processed', 'settled', 'paid'].includes(e.status));

  const addBill = async (file) => {
    setUploading(true);
    try {
      await api.uploadBill(e.id, file, profile);
    } catch (err) {
      Alert.alert('Upload failed', err.message);
    } finally {
      setUploading(false);
    }
  };

  const removeBillConfirm = (bill) =>
    Alert.alert('Remove this bill?', '', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => api.removeBill(e.id, bill).catch((err) => Alert.alert('Error', err.message)),
      },
    ]);

  const run = async (fn, doneMsg) => {
    setBusy(true);
    try {
      await fn();
      setNote('');
      if (doneMsg) Alert.alert('Done', doneMsg);
    } catch (err) {
      Alert.alert('Error', err.message);
    } finally {
      setBusy(false);
    }
  };

  // Admin edits anything any time. Requester / supervisor: directly until approved, then as an edit request.
  const isOwnerOf = e.raisedBy === profile.id || e.requestedBy === profile.id || (isSup && e.supervisorId === profile.id);
  const canEditExpense = e.status !== 'cancelled' && (isAdmin || (isOwnerOf && e.status !== 'rejected'));
  const editNeedsOk = !isAdmin && !api.DIRECT_EDIT.includes(e.status);
  const er = e.editRequest;

  // Supervisor records the vendor payment (and links the bank SMS debit, if one was picked)
  const recordPayment = ({ amt, m, rf, txnId }) =>
    run(async () => {
      await api.markProcessed(e.id, profile, { paidAmount: amt, paymentMode: m, paymentRef: rf, note }, e.fundingMode);
      if (txnId) await api.linkBankTxn(txnId, e.id, profile).catch(() => {});
    }, e.fundingMode === 'prefund' ? 'Payment recorded and deducted from your advance fund.' : 'Payment recorded. Admin will settle with you.');

  // ---------- role-based action panel ----------
  let actions = null;
  if (isAdmin && e.status === 'review') {
    actions = <ReviewPaid expense={e} profile={profile} />;
  } else if (e.status === 'review') {
    actions = (
      <Card style={{ backgroundColor: '#F4ECF8' }}>
        <Text style={{ color: '#6C3483' }}>
          Paid {money(e.paidAmount)} by {e.paymentMode}. Waiting for the admin to review and settle it.
        </Text>
      </Card>
    );
  } else if (isAdmin && ['pending', 'info_requested'].includes(e.status)) {
    actions = <AdminDecision expense={e} profile={profile} />;
  } else if (e.status === 'info_requested' && isOwner) {
    actions = <InfoReply expense={e} profile={profile} />;
  } else if (e.status === 'pending' && isOwner) {
    actions = (
      <Button
        title="Cancel Request"
        variant="outline"
        loading={busy}
        onPress={() =>
          Alert.alert('Cancel this request?', '', [
            { text: 'No', style: 'cancel' },
            { text: 'Yes, cancel', style: 'destructive', onPress: () => run(() => api.cancelExpense(e, profile)) },
          ])
        }
      />
    );
  } else if (isSup && e.supervisorId === profile.id && e.status === 'approved') {
    actions = (
      <Card style={{ padding: 18 }}>
        <Title style={{ marginTop: 0 }}>Ready for processing</Title>
        <Input label="Note (optional)" value={note} onChangeText={setNote} />
        <Button title="Start Processing" icon="play" loading={busy} onPress={() => run(() => api.startProcessing(e.id, profile, note))} />
      </Card>
    );
  } else if (isSup && e.supervisorId === profile.id && ['processing', 'partial'].includes(e.status)) {
    actions = (
      <ExpensePayCard
        expense={e}
        profile={profile}
        intro={
          e.fundingMode === 'prefund'
            ? 'Pre-funded: pay from the advance the admin gave you. Each payment is deducted from your fund automatically.'
            : 'Post-fund: pay from your own money. The admin reimburses you once it is fully paid (Settlements).'
        }
      />
    );
  } else if (isAdmin && e.status === 'partial' && !e.supervisorId) {
    actions = <ExpensePayCard expense={e} profile={profile} />;
  } else if (isAdmin && e.status === 'partial') {
    actions = (
      <Card style={{ backgroundColor: '#FFF3E0' }}>
        <Text style={{ color: '#E65100' }}>
          {e.supervisorName} has paid {money(e.paidAmount)} of {money(e.amount)}. The balance is pending with them.
        </Text>
      </Card>
    );
  } else if (isAdmin && e.status === 'processed') {
    actions = (
      <Card style={{ backgroundColor: colors.primaryLight }}>
        <Text style={{ color: colors.primaryDark }}>Supervisor has paid the vendor. Settle the amount with {e.supervisorName} from the Settlements tab.</Text>
      </Card>
    );
  }

  const details = (
    <View style={{ flex: 1 }}>
      {e.status === 'info_requested' && e.adminQuery ? (
        <Card style={{ backgroundColor: '#FFF4E5', borderColor: '#F5C27A' }}>
          <View style={[ui.row, { marginBottom: 6 }]}>
            <Ionicons name="help-circle" size={20} color="#E67E22" style={{ marginRight: 6 }} />
            <Text style={{ fontWeight: '700', color: '#B35900' }}>Admin needs more information</Text>
          </View>
          <Text style={{ color: colors.text, fontSize: 15, lineHeight: 21 }}>"{e.adminQuery}"</Text>
          <Text style={{ color: colors.muted, fontSize: 12, marginTop: 6 }}>
            {e.adminQueryBy} · {fmtDateTime(e.adminQueryAt)}
          </Text>
        </Card>
      ) : null}
      {e.status === 'pending' && e.infoReply ? (
        <Card style={{ backgroundColor: '#EAF6FF', borderColor: '#B6DCFA' }}>
          <Text style={{ fontWeight: '700', color: colors.info, marginBottom: 4 }}>Reply from {e.requestedByName}</Text>
          <Text style={{ color: colors.text }}>"{e.infoReply}"</Text>
        </Card>
      ) : null}
      <Card>
        <View style={[ui.row, { justifyContent: 'space-between', marginBottom: 6 }]}>
          <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text, flex: 1 }}>{expTitle(e)}</Text>
          <Badge meta={STATUS[e.status]} />
        </View>
        <Text style={{ fontSize: 26, fontWeight: '800', color: colors.primary, marginBottom: 8 }}>{Number(e.amount) > 0 ? money(e.amount) : 'Amount as per bill'}</Text>
        <Field label="Category" value={catLabel(e)} />
        {Array.isArray(e.items) && e.items.length ? (
          <View style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
            <Text style={{ fontSize: 12, color: colors.muted, marginBottom: 4 }}>{e.items.some((x) => x.workName) ? 'Labour' : 'Items'} ({e.items.length})</Text>
            {e.items.map((it, i) => {
              const showCrop = it.cropName && (i === 0 || e.items[i - 1].cropId !== it.cropId);
              return (
                <View key={i}>
                  {showCrop ? (
                    <Text style={{ color: colors.primaryDark, fontWeight: '700', marginTop: i ? 8 : 0 }}>
                      🌱 {it.cropName} · {it.farmName}
                    </Text>
                  ) : null}
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 }}>
                    <Text style={{ color: colors.text, flex: 1, marginRight: 8 }}>
                      {it.itemName}
                      {it.workName ? <Text style={{ color: colors.primaryDark }}>{`  · ${it.workName}`}</Text> : null}
                      {it.pumps ? (
                        <Text style={{ color: colors.muted }}>{`  ${it.pumps} pumps × ${it.mlPerPump} ml = ${it.quantity} ml`}</Text>
                      ) : it.quantity ? (
                        <Text style={{ color: colors.muted }}>{`  ${it.quantity}${it.unit ? ' ' + it.unit : ''}${it.rate ? ' × ' + money(it.rate) : ''}`}</Text>
                      ) : null}
                    </Text>
                    {it.amount ? <Text style={{ color: colors.text, fontWeight: '600' }}>{money(it.amount)}</Text> : null}
                  </View>
                </View>
              );
            })}
          </View>
        ) : null}
        {e.eventName ? <Field label="Event" value={e.eventName} /> : null}
        {e.cropName ? <Field label="Crop" value={`${e.cropName} · ${e.farmName}`} /> : null}
        {e.childName ? <Field label="Child" value={e.childName} /> : null}
        {e.personName ? <Field label="Person" value={e.personName} /> : null}
        <Field label="Vendor" value={e.vendorId ? e.vendorName : 'No vendor'} />
        <Field label="Expense date" value={fmtDate(e.expenseDate)} />
        <Field label="Requested by" value={`${e.requestedByName} · ${fmtDateTime(e.createdAt)}`} />
        {e.editedBy ? <Field label="Last edited" value={`${e.editedBy} · ${fmtDateTime(e.editedAt)}`} /> : null}
        {e.raisedByName ? <Field label="Raised by" value={`${e.raisedByName} (supervisor, on behalf of ${e.requestedByName})`} /> : null}
        {e.description ? <Field label="Details" value={e.description} /> : null}
        {e.supervisorName ? <Field label="Supervisor" value={e.supervisorName} /> : null}
        {e.fundingMode ? (
          <Field
            label="Settlement"
            value={{ prefund: 'Pre-funded from supervisor advance', postfund: 'Post-fund: supervisor reimbursed after payment', admin: 'Processed and paid by admin' }[e.fundingMode]}
          />
        ) : null}
        {e.adminNote ? <Field label="Admin note" value={e.adminNote} /> : null}
        {e.source === 'bank' ? (
          <Field label="Paid from bank" value={`${e.bank || 'Bank'}${e.bankAccount ? ' · A/c ··' + e.bankAccount : ''} · imported from SMS`} />
        ) : null}
        {e.paidAmount != null && !(e.payments || []).length ? (
          <Field label="Paid to vendor" value={`${money(e.paidAmount)} · ${e.paymentMode}${e.paymentRef ? ' · Ref ' + e.paymentRef : ''}`} />
        ) : null}
        {(e.payments || []).length ? (
          <View style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
            <Text style={{ fontSize: 12, color: colors.muted, marginBottom: 4 }}>
              Payments · {money(e.paidAmount)} paid{e.status === 'partial' && Number(e.amount) > 0 ? ` · ${money(Number(e.amount) - Number(e.paidAmount || 0))} pending` : ''}
            </Text>
            {e.payments.map((p) => (
              <Text key={p.id} style={{ color: colors.text, paddingVertical: 2 }}>
                {fmtDate(p.date)} · {money(p.amount)} · {p.mode}
                {p.ref ? ` · Ref ${p.ref}` : ''}
                {p.sourceLabel ? ` · from ${p.sourceLabel}` : ''}
                <Text style={{ color: colors.muted }}>{`  by ${p.byName}`}</Text>
              </Text>
            ))}
          </View>
        ) : null}
      </Card>

      {isAdmin ? <CategoryChange expense={e} admin={profile} /> : null}
      {isAdmin ? <EventLink expense={e} admin={profile} /> : null}

      {isAdmin || isSup ? <ExpenseSources expense={e} profile={profile} /> : null}

      <WhatsAppStatus expense={e} profile={profile} vendor={vendor || null} />

      <Card>
        <Title style={{ marginTop: 0 }}>Bills & receipts ({(e.bills || []).length})</Title>
        <BillGallery bills={e.bills || []} showMeta onRemove={isAdmin ? removeBillConfirm : undefined} />
        {canAddBill ? (
          <>
            <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 8 }}>
              {isSup ? 'Attach the vendor bill or payment receipt.' : 'Attach a bill, quotation or receipt (photo or PDF, max 10 MB).'}
            </Text>
            <BillPicker onPicked={addBill} busy={uploading} />
          </>
        ) : null}
      </Card>

      {(isSup || isAdmin) && vendor ? (
        <Card>
          <Title style={{ marginTop: 0 }}>Vendor payment details</Title>
          <Field label="Phone" value={vendor.phone} />
          <Field label="UPI" value={vendor.upiId} />
          <Field label="Bank" value={[vendor.bankName, vendor.accountNumber, vendor.ifsc].filter(Boolean).join(' · ')} />
          <Field label="Address" value={vendor.address} />
        </Card>
      ) : null}
    </View>
  );

  const side = (
    <View style={{ flex: 1 }}>
      {actions ? <View style={{ marginBottom: 12 }}>{actions}</View> : null}
      <Card>
        <Title style={{ marginTop: 0 }}>Timeline</Title>
        {(e.history || []).map((h, i) => (
          <View key={i} style={{ flexDirection: 'row', marginBottom: 12 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary, marginTop: 5, marginRight: 10 }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '600', color: colors.text }}>{h.action}</Text>
              <Text style={{ color: colors.muted, fontSize: 13 }}>
                {h.byName} · {fmtDateTime(h.at)}
              </Text>
              {h.note ? <Text style={{ color: colors.text, marginTop: 2 }}>"{h.note}"</Text> : null}
            </View>
          </View>
        ))}
      </Card>
      {isAdmin && e.status === 'paid' && Number(e.amount) > 0 && Number(e.paidAmount || 0) < Number(e.amount) - 0.5 && !e.waivedAmount ? (
        <Card style={{ backgroundColor: '#FFF3E0' }}>
          <Text style={{ color: '#E65100', fontWeight: '800' }}>
            Marked paid, but only {money(e.paidAmount || 0)} of {money(e.amount)} was paid.
          </Text>
          <Text style={{ color: colors.text, marginTop: 4, marginBottom: 10 }}>{money(Number(e.amount) - Number(e.paidAmount || 0))} is still owed.</Text>
          <Button title={`Reopen: ${money(Number(e.amount) - Number(e.paidAmount || 0))} pending`} icon="refresh" onPress={() => run(() => api.reopenAsPartial(e, profile), 'Back to Part paid. Record the rest when you pay it.')} />
        </Card>
      ) : null}
      {e.userPaid ? (
        <Card style={{ backgroundColor: ['paid', 'settled', 'processed'].includes(e.status) ? '#E8F5E9' : '#E3F2FD', borderWidth: 1, borderColor: ['paid', 'settled', 'processed'].includes(e.status) ? '#66BB6A' : '#64B5F6' }}>
          <Text style={{ fontWeight: '800', color: colors.text }}>💵 {e.userPaid.byName} already paid {money(e.userPaid.amount)}</Text>
          <Text style={{ color: colors.muted, marginTop: 2 }}>
            {e.userPaid.mode} · {fmtDate(e.userPaid.date)} ·{' '}
            {['paid', 'settled', 'processed'].includes(e.status) ? 'Repaid ✓' : e.status === 'partial' ? `Repaid ${money(e.paidAmount || 0)} so far` : 'To be repaid to them: the payment you record is the repayment'}
          </Text>
        </Card>
      ) : null}
      {er ? (
        <Card style={{ backgroundColor: '#FFF8E1', borderWidth: 1, borderColor: '#FFB300' }}>
          <Text style={{ color: '#E65100', fontWeight: '800' }}>✎ Edit waiting for admin approval</Text>
          <Text style={{ color: colors.muted, marginTop: 2, marginBottom: 8 }}>by {er.byName}</Text>
          {(er.changes || []).map((c, i) => (
            <View key={i} style={{ paddingVertical: 5, borderTopWidth: i ? 1 : 0, borderTopColor: '#FFE0B2' }}>
              <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '700' }}>{c.field}</Text>
              <Text style={{ color: colors.text }}>
                <Text style={{ textDecorationLine: 'line-through', color: colors.muted }}>{c.from}</Text>  →  <Text style={{ fontWeight: '800' }}>{c.to}</Text>
              </Text>
            </View>
          ))}
          {isAdmin ? (
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              <Button style={{ flex: 1 }} title="Approve edit" icon="checkmark" onPress={() => run(() => api.approveExpenseEdit(e, profile), 'Edit applied.')} />
              <Button style={{ flex: 1 }} variant="outline" title="Reject" icon="close" onPress={() => run(() => api.rejectExpenseEdit(e, profile), 'Edit rejected.')} />
            </View>
          ) : er.by === profile.id ? (
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              <Button style={{ flex: 1 }} variant="light" title="Change it" icon="create-outline" onPress={() => navigation.navigate('EditExpense', { id: e.id })} />
              <Button style={{ flex: 1 }} variant="outline" title="Withdraw" icon="close" onPress={() => run(() => api.rejectExpenseEdit(e, profile), 'Edit request withdrawn.')} />
            </View>
          ) : null}
        </Card>
      ) : null}
      {canEditExpense && !(er && er.by === profile.id && !isAdmin) ? (
        <Button title={editNeedsOk ? 'Edit (admin approves)' : 'Edit Expense'} icon="create-outline" variant="outline" onPress={() => navigation.navigate('EditExpense', { id: e.id })} style={{ marginBottom: 12 }} />
      ) : null}
      {isAdmin ? (
        <Button
          title="Delete Expense"
          icon="trash-outline"
          variant="danger"
          disabled={busy}
          onPress={() =>
            Alert.alert(
              'Delete this expense?',
              `"${e.title}" (${money(e.amount)}) and its bills will be permanently deleted.` +
                (e.status === 'settled' && e.fundingMode === 'prefund' ? ' The amount will be returned to the supervisor\'s advance balance.' : '') +
                (['processed', 'settled'].includes(e.status) && e.fundingMode !== 'prefund' ? ' Settlement records already made are not changed.' : ''),
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete',
                  style: 'destructive',
                  onPress: async () => {
                    setBusy(true);
                    try {
                      await api.deleteExpense(e);
                      navigation.goBack();
                    } catch (err) {
                      Alert.alert('Error', err.message);
                      setBusy(false);
                    }
                  },
                },
              ]
            )
          }
          style={{ marginBottom: 12 }}
        />
      ) : null}
    </View>
  );

  // Tablet: details and actions side by side
  return (
    <Screen>
      {isTablet ? (
        <View style={{ flexDirection: 'row' }}>
          {details}
          <View style={{ width: 16 }} />
          {side}
        </View>
      ) : (
        <>
          {details}
          {side}
        </>
      )}
    </Screen>
  );
}
