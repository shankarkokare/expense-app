import React, { useState } from 'react';
import { View, Alert } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useInbox, useExpenses } from '../../hooks';
import { resolveInboxBill } from '../../services/db';
import { Screen, Grid, Card, Chips, Button, Label, Empty, Loader, styles as ui } from '../../components/ui';
import { BillGallery } from '../../components/Bills';
import { colors } from '../../theme';
import { money, fmtDateTime } from '../../utils/format';

function InboxItem({ item, expenses }) {
  const [target, setTarget] = useState(item.candidates?.length === 1 ? item.candidates[0] : null);
  const [busy, setBusy] = useState(false);

  // Orders from this vendor that a bill could belong to (open ones first)
  const options = expenses
    .filter((e) => e.vendorId === item.vendorId && !['rejected', 'cancelled'].includes(e.status))
    .sort((a, b) => (item.candidates || []).includes(b.id) - (item.candidates || []).includes(a.id))
    .slice(0, 12)
    .map((e) => ({ key: e.id, label: `${e.orderCode || e.title} · ${money(e.amount)}` }));

  const act = async (expenseId) => {
    setBusy(true);
    try {
      await resolveInboxBill(item.id, expenseId);
    } catch (err) {
      Alert.alert('Error', err.message);
      setBusy(false);
    }
  };

  return (
    <Card>
      <View style={[ui.row, { marginBottom: 8 }]}>
        <Ionicons name="logo-whatsapp" size={20} color="#25D366" style={{ marginRight: 6 }} />
        <Text style={{ fontWeight: '700', color: colors.text, flex: 1 }}>{item.vendorName}</Text>
        <Text style={{ color: colors.muted, fontSize: 12 }}>{fmtDateTime(item.createdAt)}</Text>
      </View>
      <BillGallery bills={[item]} />
      {item.caption ? <Text style={{ color: colors.text, marginBottom: 8 }}>"{item.caption}"</Text> : null}

      <Label>Attach to order</Label>
      {options.length ? (
        <Chips options={options} value={target} onChange={setTarget} scroll={false} />
      ) : (
        <Text style={{ color: colors.muted, marginBottom: 8 }}>No orders found for this vendor.</Text>
      )}
      <View style={ui.row}>
        <Button small title="Attach" icon="attach" disabled={!target} loading={busy} onPress={() => act(target)} style={{ marginRight: 8 }} />
        <Button
          small
          variant="outline"
          title="Discard"
          disabled={busy}
          onPress={() =>
            Alert.alert('Discard this file?', '', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Discard', style: 'destructive', onPress: () => act(null) },
            ])
          }
        />
      </View>
    </Card>
  );
}

export default function WhatsAppInbox() {
  const { profile } = useAuth();
  const inbox = useInbox();
  const expenses = useExpenses(profile);
  if (!inbox || !expenses) return <Loader />;

  return (
    <Screen>
      <Text style={{ color: colors.muted, marginBottom: 12 }}>
        Bills vendors sent on WhatsApp that couldn't be matched to an order automatically (vendor has several open orders and didn't reply to a specific one).
      </Text>
      {inbox.length === 0 ? (
        <Empty icon="logo-whatsapp" text="All WhatsApp bills are matched." />
      ) : (
        <Grid items={inbox} keyExtractor={(i) => i.id} renderItem={(i) => <InboxItem item={i} expenses={expenses} />} />
      )}
    </Screen>
  );
}
