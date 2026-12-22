import React, { useState } from 'react';
import { View, Alert, Linking } from 'react-native';
import { Text } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { Card, Title, Button, styles as ui } from './ui';
import { colors } from '../theme';
import { fmtDateTime, money, catLabel, fmtDate, toWaPhone } from '../utils/format';
import { resendWhatsApp } from '../services/db';
import { sharePoPdf, hidePricesFor, qtyText } from '../utils/poPdf';

const WA_GREEN = '#25D366';
const OPEN = ['approved', 'processing', 'partial', 'processed'];

const META = {
  none: { label: 'Not sent yet', icon: 'paper-plane-outline', color: colors.muted },
  sent: { label: 'Sent to vendor', icon: 'checkmark', color: colors.muted },
  delivered: { label: 'Delivered to vendor', icon: 'checkmark-done', color: colors.muted },
  read: { label: 'Seen by vendor', icon: 'checkmark-done', color: '#34B7F1' },
  failed: { label: 'Could not send', icon: 'alert-circle', color: colors.danger },
  skipped: { label: 'Not sent', icon: 'remove-circle-outline', color: colors.warning },
};

const orderCodeOf = (e) => e.orderCode || 'PO-' + e.id.slice(0, 6).toUpperCase();

// Error from the app when the Cloud Function isn't deployed / WhatsApp API isn't configured
const isNotSetUp = (err) => {
  const c = String(err?.code || '') + ' ' + String(err?.message || '');
  return /not-found|404|unavailable|failed-precondition|not configured|phone number id/i.test(c);
};

export default function WhatsAppStatus({ expense: e, profile, vendor }) {
  const [busy, setBusy] = useState(false);
  const [autoMissing, setAutoMissing] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const canSend = OPEN.includes(e.status) && (profile.role === 'admin' || (profile.role === 'supervisor' && e.supervisorId === profile.id));
  if (!e.vendorId) return null; // no vendor on this request: nothing to order
  if (!e.whatsapp && !OPEN.includes(e.status)) return null;

  const wa = e.whatsapp || { status: 'none' };
  const m = META[wa.status] || META.sent;
  const vendorBills = (e.bills || []).filter((b) => b.source === 'whatsapp').length;
  const phone = vendor ? vendor.waPhone || toWaPhone(vendor.whatsapp || vendor.phone) : '';

  // Automatic sending through the WhatsApp Business API (Cloud Function)
  const sendAuto = async () => {
    setBusy(true);
    try {
      await resendWhatsApp(e.id);
      Alert.alert('Sent', 'Purchase order sent to the vendor on WhatsApp.');
    } catch (err) {
      if (isNotSetUp(err)) {
        setAutoMissing(true);
        Alert.alert(
          'Automatic WhatsApp not set up yet',
          'Automatic sending needs the WhatsApp Business API and the server functions to be deployed.\n\nFor now, use "Send from my WhatsApp" to send the order from your own WhatsApp.'
        );
      } else {
        Alert.alert('WhatsApp', err.message);
      }
    } finally {
      setBusy(false);
    }
  };

  // Works today without any setup: opens WhatsApp on this phone with the order message ready
  const sendManual = async () => {
    if (!phone) return Alert.alert('No WhatsApp number', 'Add the vendor\'s WhatsApp number in Vendors → Edit (admin).');
    const code = orderCodeOf(e);
    const msg =
      `Hello ${vendor?.name || e.vendorName},\n` +
      `New purchase order *${code}*\n` +
      (Array.isArray(e.items) && e.items.length
        ? e.items.map((it, i) => `${i + 1}. ${it.itemName}${qtyText(it) ? ' – ' + qtyText(it) : ''}${it.cropName ? ' (' + it.cropName + ')' : ''}`).join('\n') + '\n'
        : `Item: ${e.title}\n`) +
      (hidePricesFor(e) || !(Number(e.amount) > 0) ? '' : `Amount: ${money(e.amount)}\n`) +
      `Category: ${catLabel(e)}\n` +
      (e.expenseDate ? `Date: ${fmtDate(e.expenseDate)}\n` : '') +
      `\nPlease supply and send the bill (photo or PDF) on this chat with order number ${code}. Thank you.`;
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
    try {
      await Linking.openURL(url);
    } catch (err) {
      Alert.alert('Cannot open WhatsApp', 'Make sure WhatsApp is installed on this phone.');
    }
  };

  // Purchase order as PDF → share sheet → WhatsApp → vendor chat
  const sendPdf = async () => {
    setPdfBusy(true);
    try {
      await sharePoPdf(e, vendor);
    } catch (err) {
      Alert.alert('Could not create PDF', err.message);
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <Card>
      <View style={[ui.row, { marginBottom: 6 }]}>
        <Ionicons name="logo-whatsapp" size={22} color={WA_GREEN} style={{ marginRight: 8 }} />
        <Title style={{ marginTop: 0, marginBottom: 0, flex: 1 }}>Vendor WhatsApp</Title>
        <Text style={{ fontWeight: '700', color: colors.text }}>{orderCodeOf(e)}</Text>
      </View>

      <View style={[ui.row, { marginTop: 6 }]}>
        <Ionicons name={m.icon} size={18} color={m.color} style={{ marginRight: 6 }} />
        <Text style={{ color: m.color === colors.muted ? colors.text : m.color, fontWeight: '600' }}>{m.label}</Text>
      </View>
      {wa.sentAt ? (
        <Text style={{ color: colors.muted, fontSize: 13, marginTop: 2 }}>
          {fmtDateTime(wa.sentAt)}
          {wa.sentBy ? ` · by ${wa.sentBy}` : ''}
          {wa.to ? ` · +${wa.to}` : ''}
        </Text>
      ) : null}
      {wa.error || wa.reason ? <Text style={{ color: colors.danger, fontSize: 13, marginTop: 4 }}>{wa.error || wa.reason}</Text> : null}

      <Text style={{ color: colors.muted, fontSize: 13, marginTop: 10 }}>
        {vendorBills
          ? `${vendorBills} bill${vendorBills === 1 ? '' : 's'} received from the vendor on WhatsApp.`
          : autoMissing
          ? 'Send the order from your WhatsApp. When the vendor sends the bill, save it and attach it below under Bills & receipts.'
          : '"Send PO as PDF" creates a purchase order PDF with all items. Choose WhatsApp and the vendor\'s chat.'}
      </Text>

      {canSend ? (
        <View style={[ui.row, { flexWrap: 'wrap', marginTop: 12 }]}>
          <Button
            small
            icon="document-text-outline"
            title="Send PO as PDF"
            loading={pdfBusy}
            onPress={sendPdf}
            style={{ marginRight: 8, marginBottom: 8, backgroundColor: WA_GREEN, borderColor: WA_GREEN }}
          />
          <Button
            small
            variant="outline"
            icon="logo-whatsapp"
            title="Send as message"
            onPress={sendManual}
            style={{ marginRight: 8, marginBottom: 8 }}
          />
          <Button
            small
            variant="outline"
            icon="flash-outline"
            title={wa.messageId ? 'Resend automatically' : 'Send automatically'}
            loading={busy}
            onPress={sendAuto}
            style={{ marginBottom: 8 }}
          />
        </View>
      ) : null}
    </Card>
  );
}
