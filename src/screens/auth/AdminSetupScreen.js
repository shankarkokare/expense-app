import React, { useState } from 'react';
import { Alert } from 'react-native';
import { Text } from '../../i18n/Text';
import { createUserWithEmailAndPassword, deleteUser } from 'firebase/auth';
import { auth } from '../../firebase';
import { bootstrapAdmin } from '../../services/db';
import { Screen, Input, Button, Card } from '../../components/ui';
import { colors } from '../../theme';
import { friendlyAuthError } from '../../utils/format';

// One-time setup. The database rules + transaction guarantee only ONE admin can ever exist.
export default function AdminSetupScreen() {
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v }));

  const submit = async () => {
    if (!f.name.trim() || !f.email.trim() || !f.password) return Alert.alert('Missing details', 'Name, email and password are required.');
    if (f.password !== f.confirm) return Alert.alert('Password mismatch', 'Passwords do not match.');
    setBusy(true);
    let cred;
    try {
      cred = await createUserWithEmailAndPassword(auth, f.email.trim(), f.password);
      await bootstrapAdmin(cred.user.uid, { name: f.name.trim(), email: f.email.trim(), phone: f.phone.trim() });
    } catch (e) {
      if (cred?.user) await deleteUser(cred.user).catch(() => {});
      Alert.alert('Setup failed', friendlyAuthError(e));
      setBusy(false);
    }
  };

  return (
    <Screen narrow>
      <Card style={{ padding: 20 }}>
        <Text style={{ color: colors.muted, marginBottom: 16 }}>
          Create the single administrator account. This can only be done once.
        </Text>
        <Input label="Full name" value={f.name} onChangeText={set('name')} />
        <Input label="Email" value={f.email} onChangeText={set('email')} autoCapitalize="none" keyboardType="email-address" />
        <Input label="Phone" value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" />
        <Input label="Password" value={f.password} onChangeText={set('password')} secureTextEntry />
        <Input label="Confirm password" value={f.confirm} onChangeText={set('confirm')} secureTextEntry />
        <Button title="Create Admin" onPress={submit} loading={busy} />
      </Card>
    </Screen>
  );
}
