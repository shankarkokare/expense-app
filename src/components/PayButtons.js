import React, { useState } from 'react';
import { View, Alert, Linking, Modal, Platform, ScrollView, TouchableOpacity } from 'react-native';
import { Text } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import UpiPay from '../../modules/upi-pay';
import { useBankTxns } from '../hooks';
import { smsSupported, readRecentSms } from '../services/sms';
import { parseBankSms } from '../utils/bankSms';
import { Button, Input, Chips, styles as ui } from './ui';
import Select from './Select';
import { colors } from '../theme';
import { money, fmtDate, todayISO } from '../utils/format';
import { buildUpiUrl, parseUpiResponse, isValidVpa, PHONEPE_PKG } from '../utils/upi';

const PHONEPE_PURPLE = '#5F259F';

// Pay the vendor through PhonePe / any UPI app, or pick an already-made payment from bank SMS.
// onResult({ amount, mode, ref, date, bankTxnId?, auto }) fills / records the payment.
export default function PayButtons({ amount, vendor, note, refCode, profile, onResult }) {
  const bankTxns = useBankTxns(profile) || [];
  const [confirm, setConfirm] = useState(null); // { mode } while asking "did it go through?"
  const [manualRef, setManualRef] = useState('');
  const [more, setMore] = useState(false); // other UPI ways
  const [sms, setSms] = useState(null); // { debits, all, tab } while the SMS picker is open
  const [smsBusy, setSmsBusy] = useState(false);
  const vpa = vendor?.upiId ? String(vendor.upiId).trim() : '';
  const canUpi = isValidVpa(vpa) && Number(amount) > 0;

  // my bank debits not yet used for anything
  const mine = bankTxns
    .filter((t) => t.createdBy === profile.id && t.status === 'pending')
    .sort((a, b) => (b.smsDate || 0) - (a.smsDate || 0))
    .slice(0, 50);

  const pay = async (pkg, { withAmount = true } = {}) => {
    const url = buildUpiUrl({ vpa, name: vendor.name, amount, note, ref: refCode, withAmount });
    const mode = pkg === PHONEPE_PKG ? 'UPI (PhonePe)' : 'UPI';
    if (UpiPay) {
      if (pkg && !UpiPay.isAppInstalled(pkg)) {
        Alert.alert('PhonePe not installed', 'Install PhonePe, or use "Other UPI app".');
        return;
      }
      try {
        const r = parseUpiResponse(await UpiPay.pay(url, pkg || null));
        if (r.status === 'SUCCESS') {
          onResult({ amount: Number(amount), mode, ref: r.approvalRef || r.txnId, date: todayISO(), auto: true });
        } else if (r.status === 'FAILURE') {
          Alert.alert('Payment not completed', 'The UPI app did not complete the payment. No money was recorded. Use "Pay in PhonePe" (copies the UPI ID) instead.');
        } else {
          setManualRef(r.approvalRef || r.txnId || '');
          setConfirm({ mode });
        }
      } catch (e) {
        Alert.alert('Could not open UPI app', e.message);
      }
    } else {
      // iPhone / Expo Go: open the app, then ask the user to confirm
      const target = pkg === PHONEPE_PKG ? url.replace('upi://pay', 'phonepe://pay') : url;
      Linking.openURL(target)
        .catch(() => Linking.openURL(url))
        .catch(() => Alert.alert('No UPI app', 'Install PhonePe or another UPI app to pay from here.'));
      setManualRef('');
      setTimeout(() => setConfirm({ mode }), 800);
    }
  };

  // Copy the UPI ID (and amount) and open PhonePe: pay there by hand, then confirm here
  const copyAndOpen = async () => {
    await Clipboard.setStringAsync(vpa);
    const opened = UpiPay && UpiPay.openApp ? UpiPay.openApp(PHONEPE_PKG) : false;
    if (!opened) await Linking.openURL('phonepe://').catch(() => {});
    Alert.alert('UPI ID copied', `In PhonePe tap "To UPI ID / Number", paste ${vpa} and pay ${money(amount)}.`);
    setManualRef('');
    setTimeout(() => setConfirm({ mode: 'UPI (PhonePe)' }), 600);
  };

  // Read the phone's SMS now and pick the payment message
  const openSms = async () => {
    setSmsBusy(true);
    try {
      const r = await readRecentSms(10);
      setSms({ ...r, tab: r.debits.length ? 'debits' : 'all' });
    } catch (e) {
      Alert.alert('SMS', e.message);
    } finally {
      setSmsBusy(false);
    }
  };
  const pickSms = (m) => {
    const t = m.amount ? m : parseBankSms(m.body, m.address, m.date);
    if (!t || !t.amount) return Alert.alert('No amount found', 'This message does not look like a bank debit. Choose another message.');
    setSms(null);
    onResult({ amount: t.amount, mode: t.mode === 'UPI' ? 'UPI' : t.mode || 'Bank Transfer', ref: t.ref || '', date: t.date, auto: false });
  };

  const pickBank = (id) => {
    const t = mine.find((x) => x.id === id);
    if (!t) return;
    onResult({ amount: t.amount, mode: t.mode === 'UPI' ? 'UPI' : t.mode || 'Bank Transfer', ref: t.ref || '', date: t.date, bankTxnId: t.id, auto: false });
  };

  return (
    <View style={{ marginBottom: 6 }}>
      {canUpi ? (
        <>
          <Button
            title={`Pay ${money(amount)} in PhonePe`}
            icon="phone-portrait-outline"
            onPress={copyAndOpen}
            style={{ backgroundColor: PHONEPE_PURPLE, borderColor: PHONEPE_PURPLE, marginBottom: 4 }}
          />
          <Text style={{ color: colors.muted, fontSize: 12, marginBottom: 8 }}>
            Copies {vpa} and opens PhonePe: tap "To UPI ID / Number", paste, pay {money(amount)}, then come back and confirm.
          </Text>
          {more ? (
            <View style={{ backgroundColor: colors.bg || '#F5F7F6', borderRadius: 10, padding: 10, marginBottom: 8 }}>
              <Text style={{ color: colors.muted, fontSize: 12, marginBottom: 8 }}>
                These fill in the payment automatically, but PhonePe and GPay often refuse them for personal UPI IDs ("security reasons"). They usually work for business / merchant UPI IDs.
              </Text>
              <Button small variant="outline" icon="flash-outline" title="Direct PhonePe link" onPress={() => pay(PHONEPE_PKG)} style={{ alignSelf: 'flex-start', marginBottom: 6 }} />
              <Button small variant="outline" icon="apps-outline" title="Other UPI app (GPay, Paytm…)" onPress={() => pay(null)} style={{ alignSelf: 'flex-start' }} />
            </View>
          ) : (
            <Text onPress={() => setMore(true)} style={{ color: colors.primary, fontSize: 12, marginBottom: 8 }}>
              Other ways: direct UPI link
            </Text>
          )}
        </>
      ) : (
        <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 10 }}>
          <Ionicons name="information-circle-outline" size={13} /> Add the UPI ID ({vendor?.name || 'vendor'}) to pay with PhonePe from here.
        </Text>
      )}

      {smsSupported ? (
        <Button small variant="light" icon="chatbox-ellipses-outline" title="Already paid? Read SMS & pick the message" loading={smsBusy} onPress={openSms} style={{ alignSelf: 'flex-start', marginBottom: 8 }} />
      ) : null}

      {mine.length ? (
        <Select
          label="Or pick from imported bank SMS"
          value={null}
          options={mine.map((t) => ({
            key: t.id,
            label: `${money(t.amount)} · ${t.merchant}`,
            sub: `${fmtDate(t.date)} · ${t.bank}${t.ref ? ' · Ref ' + t.ref : ''}`,
            icon: 'card-outline',
          }))}
          onChange={pickBank}
          placeholder="Choose a debit from your bank messages"
          searchable
        />
      ) : null}

      <Modal visible={!!sms} animationType="slide" onRequestClose={() => setSms(null)}>
        <View style={{ flex: 1, backgroundColor: '#fff', paddingTop: 40 }}>
          <View style={[ui.row, { paddingHorizontal: 16, marginBottom: 8, justifyContent: 'space-between' }]}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>Pick the payment SMS</Text>
            <TouchableOpacity onPress={() => setSms(null)} hitSlop={10}>
              <Ionicons name="close" size={24} color={colors.text} />
            </TouchableOpacity>
          </View>
          {sms ? (
            <>
              <View style={{ paddingHorizontal: 16 }}>
                <Chips
                  options={[
                    { key: 'debits', label: `Bank debits (${sms.debits.length})`, icon: 'card-outline' },
                    { key: 'all', label: 'All messages', icon: 'chatbubbles-outline' },
                  ]}
                  value={sms.tab}
                  onChange={(t) => setSms((x) => ({ ...x, tab: t }))}
                  scroll={false}
                />
              </View>
              <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4, paddingBottom: 40 }}>
                {(sms.tab === 'debits' ? sms.debits : sms.all).length === 0 ? (
                  <Text style={{ color: colors.muted }}>No messages in the last 10 days.</Text>
                ) : null}
                {(sms.tab === 'debits' ? sms.debits : sms.all).map((m) => (
                  <TouchableOpacity key={m.key} onPress={() => pickSms(m)} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12, marginBottom: 8 }}>
                    {m.amount ? (
                      <Text style={{ fontWeight: '800', color: colors.text, marginBottom: 2 }}>
                        {money(m.amount)} · {m.merchant || m.bank}
                        {m.ref ? <Text style={{ color: colors.muted, fontWeight: '400' }}>{`  Ref ${m.ref}`}</Text> : null}
                      </Text>
                    ) : null}
                    <Text style={{ color: colors.muted, fontSize: 12 }}>
                      {m.address} · {new Date(m.smsDate || m.date).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </Text>
                    <Text style={{ color: colors.text, fontSize: 13, marginTop: 4 }} numberOfLines={4}>
                      {m.body}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </>
          ) : null}
        </View>
      </Modal>

      <Modal visible={!!confirm} transparent animationType="fade" onRequestClose={() => setConfirm(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 24 }}>
          <View style={{ backgroundColor: '#fff', borderRadius: 18, padding: 20 }}>
            <View style={[ui.row, { marginBottom: 8 }]}>
              <Ionicons name="help-circle-outline" size={24} color={colors.warning} style={{ marginRight: 8 }} />
              <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>Did the payment go through?</Text>
            </View>
            <Text style={{ color: colors.muted, marginBottom: 12 }}>
              {money(amount)} to {vendor?.name}. Enter the UPI reference from the payment receipt if you have it.
            </Text>
            <Input label="UPI reference / transaction ID (optional)" value={manualRef} onChangeText={setManualRef} />
            <Button
              title="Yes, paid"
              icon="checkmark"
              onPress={() => {
                const m = confirm.mode;
                setConfirm(null);
                onResult({ amount: Number(amount), mode: m, ref: manualRef.trim(), date: todayISO(), auto: false });
              }}
            />
            <Button
              title="No, not paid"
              variant="outline"
              onPress={() => setConfirm(null)}
              style={{ marginTop: 10 }}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}
