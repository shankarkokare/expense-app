import React, { useState } from 'react';
import { View, Alert, TouchableOpacity } from 'react-native';
import { Text } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useReceivedFunds, useFundUses, useMoneyEntries } from '../hooks';
import { addFundUse, deleteFundUse } from '../services/db';
import { Card, Title, Input, Button, styles as ui } from './ui';
import Select from './Select';
import { colors } from '../theme';
import { money, fmtDate, todayISO } from '../utils/format';
import { receivedBalances, receivedTitle, sortEntries } from '../utils/moneyBooks';

// Received funds (incl. new loans and crop sales) with what is still unused
export function useOpenFunds(profile) {
  const isAdmin = profile.role === 'admin';
  const received = useReceivedFunds(profile);
  const uses = useFundUses(['admin', 'supervisor'].includes(profile.role));
  const personal = useMoneyEntries(isAdmin ? profile : null, 'personal'); // only the admin can read personal payments
  const ready = !!received && !!uses && (!isAdmin || !!personal);
  const balances = ready ? receivedBalances(received, personal || [], uses) : {};
  return { ready, received: received || [], uses: uses || [], balances };
}

export const sourceOf = (r) => ({ id: r.id, label: receivedTitle(r), loanId: r.loanId || null });

// Optional "Source of funds" dropdown: open received funds only
export function FundSourceSelect({ profile, value, onChange, label = 'Source of funds (optional)', funds }) {
  const own = useOpenFunds(profile);
  const { ready, received, balances } = funds || own;
  if (!ready) return null;
  const open = sortEntries(received).filter((r) => balances[r.id] > 0 || r.id === value?.id);
  if (!open.length)
    return <Text style={{ color: colors.muted, fontSize: 12, marginBottom: 10 }}>Source of funds: no open received funds to link (optional).</Text>;
  return (
    <Select
      label={label}
      value={value ? value.id : '__none'}
      options={[
        { key: '__none', label: 'Not linked', icon: 'remove-circle-outline' },
        ...open.map((r) => ({
          key: r.id,
          label: receivedTitle(r),
          sub: `${money(balances[r.id])} left of ${money(r.amount)} · ${fmtDate(r.date)}`,
          icon: r.fundType === 'loan' ? 'cash-outline' : r.fundType === 'crop' ? 'leaf-outline' : 'wallet-outline',
        })),
      ]}
      onChange={(k) => onChange(k === '__none' ? null : sourceOf(received.find((r) => r.id === k)))}
      searchable={open.length > 8}
    />
  );
}

const PAID_STATES = ['partial', 'review', 'processed', 'settled', 'paid'];

// Expense detail: which received funds paid for this expense, and link more (admin / assigned supervisor)
export function ExpenseSources({ expense: e, profile }) {
  const navigation = useNavigation();
  const funds = useOpenFunds(profile);
  const [src, setSrc] = useState(null);
  const [amt, setAmt] = useState('');
  const [busy, setBusy] = useState(false);
  const isAdmin = profile.role === 'admin';
  const canSee = isAdmin || profile.role === 'supervisor';
  if (!canSee || !funds.ready) return null;
  const mine = funds.uses.filter((u) => u.expenseId === e.id);
  const canLink = (isAdmin || e.supervisorId === profile.id) && PAID_STATES.includes(e.status);
  if (!mine.length && !canLink) return null;
  const linked = mine.reduce((t, u) => t + Number(u.amount || 0), 0);
  const paid = Number(e.paidAmount ?? e.amount ?? 0);
  const left = Math.max(0, Math.round((paid - linked) * 100) / 100);

  const link = async () => {
    const a = Number(amt || left);
    if (!src) return Alert.alert('Source of funds', 'Choose the received fund.');
    if (!(a > 0)) return Alert.alert('Amount', 'Enter the amount paid from this fund.');
    const bal = funds.balances[src.id];
    const go = async () => {
      setBusy(true);
      try {
        await addFundUse(profile, e, src, a, todayISO());
        setSrc(null);
        setAmt('');
      } catch (err) {
        Alert.alert('Error', err.message);
      } finally {
        setBusy(false);
      }
    };
    if (bal != null && a > bal + 0.01)
      return Alert.alert('More than what is left', `Only ${money(bal)} is left in ${src.label}. Link anyway?`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Link', onPress: go },
      ]);
    go();
  };

  return (
    <Card>
      <Title style={{ marginTop: 0 }}>Source of funds</Title>
      {mine.length === 0 ? <Text style={{ color: colors.muted, marginBottom: 8 }}>Not linked to any received fund (optional).</Text> : null}
      {mine.map((u) => (
        <View key={u.id} style={[ui.row, { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.border }]}>
          <Ionicons name="wallet-outline" size={18} color={colors.primary} style={{ marginRight: 8 }} />
          <TouchableOpacity style={{ flex: 1 }} onPress={() => (u.loanId ? navigation.navigate('LoanDetail', { id: u.loanId }) : null)} disabled={!u.loanId}>
            <Text style={{ color: colors.text, fontWeight: '600' }}>
              {money(u.amount)} · {u.receivedLabel || 'Received funds'}
            </Text>
            <Text style={{ color: colors.muted, fontSize: 12 }}>
              {fmtDate(u.date)} · by {u.byName}
            </Text>
          </TouchableOpacity>
          {isAdmin || u.by === profile.id ? (
            <TouchableOpacity
              hitSlop={10}
              onPress={() =>
                Alert.alert('Remove this link?', `${money(u.amount)} from ${u.receivedLabel}. The money goes back to that received fund.`, [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Remove', style: 'destructive', onPress: () => deleteFundUse(u.id).catch((x) => Alert.alert('Error', x.message)) },
                ])
              }
            >
              <Ionicons name="close-circle-outline" size={20} color={colors.danger} />
            </TouchableOpacity>
          ) : null}
        </View>
      ))}
      {canLink ? (
        <View style={{ marginTop: 10 }}>
          <FundSourceSelect profile={profile} value={src} onChange={setSrc} label="Link a received fund" funds={funds} />
          {src ? (
            <>
              <Input label="Amount from this fund (₹)" value={amt} onChangeText={setAmt} keyboardType="decimal-pad" placeholder={left ? String(left) : ''} />
              <Button small title="Link source" icon="link-outline" loading={busy} onPress={link} style={{ alignSelf: 'flex-start' }} />
            </>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}
