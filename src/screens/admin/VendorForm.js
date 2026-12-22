import React, { useState } from 'react';
import { View, Switch, Alert } from 'react-native';
import { Text } from '../../i18n/Text';
import { useAuth } from '../../context/AuthContext';
import { saveVendor } from '../../services/db';
import { Screen, Card, Input, Button, Chips, Label, styles as ui } from '../../components/ui';
import { colors, CATEGORIES } from '../../theme';
import { toWaPhone } from '../../utils/format';

export default function VendorForm({ route, navigation }) {
  const { profile } = useAuth();
  const existing = route.params?.vendor;
  const [f, setF] = useState({
    name: existing?.name || '',
    contactPerson: existing?.contactPerson || '',
    phone: existing?.phone || '',
    categories: existing?.categories || CATEGORIES.map((c) => c.key),
    upiId: existing?.upiId || '',
    bankName: existing?.bankName || '',
    accountNumber: existing?.accountNumber || '',
    ifsc: existing?.ifsc || '',
    gstin: existing?.gstin || '',
    address: existing?.address || '',
    active: existing?.active ?? true,
    whatsapp: existing?.whatsapp || existing?.phone || '',
    whatsappEnabled: existing?.whatsappEnabled ?? true,
  });
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v }));

  const save = async () => {
    if (!f.name.trim()) return Alert.alert('Missing name', 'Vendor name is required.');
    if (!f.categories.length) return Alert.alert('Category', 'Select at least one category.');
    const waPhone = toWaPhone(f.whatsapp || f.phone);
    if (f.whatsappEnabled && !waPhone)
      return Alert.alert('WhatsApp number', 'Enter a valid WhatsApp number (10 digits, or with country code), or turn off WhatsApp orders.');
    setBusy(true);
    try {
      await saveVendor(existing?.id, { ...f, name: f.name.trim(), waPhone }, profile);
      navigation.goBack();
    } catch (e) {
      Alert.alert('Error', e.message);
      setBusy(false);
    }
  };

  return (
    <Screen narrow>
      <Card style={{ padding: 18 }}>
        <Input label="Vendor / shop name *" value={f.name} onChangeText={set('name')} />
        <Input label="Contact person" value={f.contactPerson} onChangeText={set('contactPerson')} />
        <Input label="Phone" value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" />
        <Input label="WhatsApp number" value={f.whatsapp} onChangeText={set('whatsapp')} keyboardType="phone-pad" placeholder="Same as phone if blank" />
        <View style={[ui.row, { justifyContent: 'space-between', marginBottom: 14 }]}>
          <Text style={{ fontSize: 15, color: colors.text, flex: 1, marginRight: 10 }}>
            Send purchase orders on WhatsApp when approved
          </Text>
          <Switch value={f.whatsappEnabled} onValueChange={set('whatsappEnabled')} trackColor={{ true: colors.primary }} />
        </View>
        <Label>Serves categories *</Label>
        <Chips options={CATEGORIES} value={f.categories} onChange={set('categories')} multi scroll={false} />
        <Input label="UPI ID (for PhonePe / GPay payments)" placeholder="e.g. 98xxxxxx10@ybl" value={f.upiId} onChangeText={set('upiId')} autoCapitalize="none" />
        <Input label="Bank name" value={f.bankName} onChangeText={set('bankName')} />
        <Input label="Account number" value={f.accountNumber} onChangeText={set('accountNumber')} keyboardType="number-pad" />
        <Input label="IFSC" value={f.ifsc} onChangeText={set('ifsc')} autoCapitalize="characters" />
        <Input label="GSTIN (optional)" value={f.gstin} onChangeText={set('gstin')} autoCapitalize="characters" />
        <Input label="Address" value={f.address} onChangeText={set('address')} multiline />
        <View style={[ui.row, { justifyContent: 'space-between', marginBottom: 18 }]}>
          <Text style={{ fontSize: 15, color: colors.text }}>Active (visible to users)</Text>
          <Switch value={f.active} onValueChange={set('active')} trackColor={{ true: colors.primary }} />
        </View>
        <Button title={existing ? 'Save Changes' : 'Onboard Vendor'} onPress={save} loading={busy} />
      </Card>
    </Screen>
  );
}
