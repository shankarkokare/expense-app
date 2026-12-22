import React, { useState } from 'react';
import { View, Switch, Alert } from 'react-native';
import { Text } from '../../i18n/Text';
import { useAuth } from '../../context/AuthContext';
import { createFarm, updateFarm } from '../../services/db';
import { Screen, Card, Input, Button, Chips, Label, styles as ui } from '../../components/ui';
import { colors, FARM_UNITS } from '../../theme';

// Admin only: register / edit a farm
export default function FarmForm({ route, navigation }) {
  const { profile } = useAuth();
  const existing = route.params?.farm;
  const [f, setF] = useState({
    farmCode: existing?.farmCode || '',
    name: existing?.name || '',
    size: existing ? String(existing.size) : '',
    unit: existing?.unit || 'acres',
    location: existing?.location || '',
    notes: existing?.notes || '',
    active: existing?.active ?? true,
  });
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v }));

  const save = async () => {
    const code = f.farmCode.trim();
    if (!f.name.trim()) return Alert.alert('Missing name', 'Enter the farm name.');
    if (!existing && !/^[A-Za-z0-9-]{2,20}$/.test(code))
      return Alert.alert('Farm ID', 'Farm ID must be 2–20 letters, numbers or "-" (e.g. FARM-01).');
    const size = Number(f.size);
    if (!size || size <= 0) return Alert.alert('Farm size', 'Enter a valid farm size.');
    setBusy(true);
    try {
      if (existing) await updateFarm(existing.id, f);
      else await createFarm(profile, f);
      navigation.goBack();
    } catch (e) {
      Alert.alert('Error', e.message);
      setBusy(false);
    }
  };

  return (
    <Screen narrow>
      <Card style={{ padding: 18 }}>
        <Input
          label="Farm ID *"
          value={f.farmCode}
          onChangeText={set('farmCode')}
          autoCapitalize="characters"
          placeholder="e.g. FARM-01"
          editable={!existing}
          style={existing ? { backgroundColor: colors.bg, color: colors.muted } : null}
        />
        {existing ? <Text style={{ color: colors.muted, fontSize: 12, marginTop: -8, marginBottom: 12 }}>Farm ID can't be changed.</Text> : null}
        <Input label="Farm name *" value={f.name} onChangeText={set('name')} placeholder="e.g. Riverside Farm" />
        <Input label="Farm size *" value={f.size} onChangeText={set('size')} keyboardType="decimal-pad" placeholder="0" />
        <Label>Unit</Label>
        <Chips options={FARM_UNITS} value={f.unit} onChange={set('unit')} scroll={false} />
        <Input label="Location / village" value={f.location} onChangeText={set('location')} />
        <Input label="Notes (survey no., soil, water source…)" value={f.notes} onChangeText={set('notes')} multiline />
        <View style={[ui.row, { justifyContent: 'space-between', marginBottom: 18 }]}>
          <Text style={{ fontSize: 15, color: colors.text }}>Active (crops can be registered)</Text>
          <Switch value={f.active} onValueChange={set('active')} trackColor={{ true: colors.primary }} />
        </View>
        <Button title={existing ? 'Save Changes' : 'Register Farm'} onPress={save} loading={busy} />
      </Card>
    </Screen>
  );
}
