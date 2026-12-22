import React, { useEffect, useState } from 'react';
import { View, Switch, Alert } from 'react-native';
import { Text } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { lockSettings, setMpin, clearMpin, setBiometric, biometricKind, askBiometric } from '../services/appLock';
import { Card, Title, Input, Button, styles as ui } from './ui';
import { colors } from '../theme';

// My Profile → App lock: 4-digit MPIN and fingerprint / Face ID (this phone only)
export default function AppLockSettings({ profile }) {
  const [s, setS] = useState(null);
  const [kind, setKind] = useState(null);
  const [mode, setMode] = useState(null); // null | 'set'
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const load = () => lockSettings(profile.id).then(setS);
  useEffect(() => {
    load();
    biometricKind().then(setKind);
  }, [profile.id]);
  if (!s) return null;
  const bioName = kind === 'face' ? 'Face ID' : 'Fingerprint';

  const saveMpin = async () => {
    if (!/^\d{4}$/.test(p1)) return Alert.alert('MPIN', 'Enter 4 digits.');
    if (p1 !== p2) return Alert.alert('MPIN', 'The two MPINs do not match.');
    await setMpin(profile.id, p1);
    setMode(null);
    setP1('');
    setP2('');
    load();
    Alert.alert('MPIN set', 'You will be asked for it when the app opens.');
  };
  const toggleBio = async (on) => {
    if (on && !(await askBiometric(`Turn on ${bioName}`))) return;
    await setBiometric(profile.id, on);
    load();
  };

  return (
    <Card style={{ padding: 16 }}>
      <View style={ui.row}>
        <Ionicons name="lock-closed-outline" size={20} color={colors.primary} style={{ marginRight: 8 }} />
        <Title style={{ marginTop: 0, marginBottom: 0, flex: 1 }}>App lock</Title>
      </View>
      <Text style={{ color: colors.muted, fontSize: 12, marginTop: 4, marginBottom: 12 }}>
        Open the app with an MPIN or {kind ? bioName.toLowerCase() : 'fingerprint / Face ID'} instead of your password. Saved on this phone only.
      </Text>

      <View style={[ui.row, { paddingVertical: 8 }]}>
        <Ionicons name="keypad-outline" size={20} color={colors.text} style={{ marginRight: 10 }} />
        <Text style={{ flex: 1, fontWeight: '600', color: colors.text }}>4-digit MPIN</Text>
        <Text style={{ color: s.hasMpin ? colors.primary : colors.muted, fontWeight: '700' }}>{s.hasMpin ? 'On' : 'Off'}</Text>
      </View>
      {mode === 'set' ? (
        <View>
          <Input label="New MPIN" value={p1} onChangeText={(v) => setP1(v.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" secureTextEntry maxLength={4} />
          <Input label="Enter it again" value={p2} onChangeText={(v) => setP2(v.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" secureTextEntry maxLength={4} />
          <View style={ui.row}>
            <Button title="Save MPIN" icon="checkmark" onPress={saveMpin} style={{ flex: 1, marginRight: 8 }} />
            <Button title="Cancel" variant="outline" onPress={() => setMode(null)} style={{ flex: 1 }} />
          </View>
        </View>
      ) : (
        <View style={ui.row}>
          <Button title={s.hasMpin ? 'Change MPIN' : 'Set MPIN'} variant="outline" onPress={() => setMode('set')} style={{ flex: 1, marginRight: s.hasMpin ? 8 : 0 }} />
          {s.hasMpin ? (
            <Button
              title="Remove"
              variant="danger"
              onPress={() =>
                Alert.alert('Remove MPIN?', '', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Remove', style: 'destructive', onPress: () => clearMpin(profile.id).then(load) },
                ])
              }
              style={{ flex: 1 }}
            />
          ) : null}
        </View>
      )}

      <View style={[ui.row, { paddingVertical: 10, marginTop: 8, borderTopWidth: 1, borderTopColor: colors.border }]}>
        <Ionicons name={kind === 'face' ? 'scan-outline' : 'finger-print'} size={20} color={colors.text} style={{ marginRight: 10 }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '600', color: colors.text }}>{kind ? bioName : 'Fingerprint / Face ID'}</Text>
          {!kind ? <Text style={{ color: colors.muted, fontSize: 12 }}>Set it up in the phone's settings first</Text> : null}
        </View>
        <Switch value={s.biometric} disabled={!kind} onValueChange={toggleBio} trackColor={{ true: colors.primary }} />
      </View>
    </Card>
  );
}
