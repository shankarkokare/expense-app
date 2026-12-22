import React, { useEffect, useState } from 'react';
import { Modal, View, ScrollView, TouchableOpacity } from 'react-native';
import { Text } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLoans } from '../hooks';
import { colors } from '../theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { money, fmtDate, todayISO } from '../utils/format';
import { computeLoan } from '../utils/loan';
import { EmiConfirm } from './EmiPanel';
import { Button } from './ui';

const snoozeKey = (loanId, due) => `emi_snooze_${loanId}_${due}`;

// The day after an EMI date, asks whether the EMI was deducted (only for loans you created)
export default function EmiReminder({ profile }) {
  const loans = useLoans(profile);
  const [snoozed, setSnoozed] = useState(null); // { key: 'YYYY-MM-DD' }
  const [hiddenNow, setHiddenNow] = useState({}); // closed for this app session
  const insets = useSafeAreaInsets();

  const due = (loans || []).filter(
    (l) => l.createdBy === profile.id && l.interestType === 'emi' && l.emiState && l.repayment && computeLoan(l).emiDue
  );

  useEffect(() => {
    let alive = true;
    (async () => {
      const keys = due.map((l) => snoozeKey(l.id, l.emiState.nextDueDate));
      const pairs = keys.length ? await AsyncStorage.multiGet(keys) : [];
      if (alive) setSnoozed(Object.fromEntries(pairs));
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [due.map((l) => l.id + l.emiState.nextDueDate).join(',')]);

  if (!snoozed) return null;
  const today = todayISO();
  const loan = due.find((l) => {
    const k = snoozeKey(l.id, l.emiState.nextDueDate);
    return snoozed[k] !== today && !hiddenNow[k];
  });
  if (!loan) return null;
  const key = snoozeKey(loan.id, loan.emiState.nextDueDate);

  const remindTomorrow = async () => {
    await AsyncStorage.setItem(key, today);
    setSnoozed((s) => ({ ...s, [key]: today }));
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={() => setHiddenNow((h) => ({ ...h, [key]: true }))}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' }}>
        <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '90%' }}>
          <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 20 + insets.bottom }} keyboardShouldPersistTaps="handled">
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
              <Ionicons name="alarm-outline" size={24} color={colors.warning} style={{ marginRight: 8 }} />
              <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, flex: 1 }}>EMI check</Text>
              <TouchableOpacity onPress={() => setHiddenNow((h) => ({ ...h, [key]: true }))} hitSlop={10}>
                <Ionicons name="close" size={24} color={colors.muted} />
              </TouchableOpacity>
            </View>
            <Text style={{ color: colors.text, fontSize: 15, lineHeight: 22, marginBottom: 12 }}>
              Was the EMI of <Text style={{ fontWeight: '800' }}>{money(loan.repayment.emiAmount)}</Text> for{' '}
              <Text style={{ fontWeight: '800' }}>{loan.partyName}</Text>
              {loan.repayment.accountNumber ? ` (A/c ${loan.repayment.accountNumber})` : ''} due on{' '}
              <Text style={{ fontWeight: '800' }}>{fmtDate(loan.emiState.nextDueDate)}</Text> {loan.type === 'borrowed' ? 'deducted' : 'received'}?
            </Text>
            <EmiConfirm loan={loan} profile={profile} compact />
            <Button title="Not yet, remind me tomorrow" variant="light" icon="time-outline" onPress={remindTomorrow} style={{ marginTop: 10 }} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
