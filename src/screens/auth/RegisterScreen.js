import React, { useState } from 'react';
import { Alert } from 'react-native';
import { Text } from '../../i18n/Text';
import { createUserWithEmailAndPassword, deleteUser } from 'firebase/auth';
import { auth } from '../../firebase';
import { createUserProfile } from '../../services/db';
import { Screen, Input, Button, Card, Chips, Label } from '../../components/ui';
import { colors } from '../../theme';
import { friendlyAuthError } from '../../utils/format';

const ROLES = [
  { key: 'user', label: 'User', icon: 'person-outline' },
  { key: 'supervisor', label: 'Supervisor', icon: 'briefcase-outline' },
];

export default function RegisterScreen() {
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '', confirm: '', role: 'user' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v }));

  const submit = async () => {
    if (!f.name.trim() || !f.email.trim() || !f.password) return Alert.alert('Missing details', 'Name, email and password are required.');
    if (f.password !== f.confirm) return Alert.alert('Password mismatch', 'Passwords do not match.');
    setBusy(true);
    let cred;
    try {
      cred = await createUserWithEmailAndPassword(auth, f.email.trim(), f.password);
      await createUserProfile(cred.user.uid, { name: f.name.trim(), email: f.email.trim(), phone: f.phone.trim(), role: f.role });
      // AuthContext now shows the "waiting for admin approval" screen
    } catch (e) {
      if (cred?.user) await deleteUser(cred.user).catch(() => {});
      Alert.alert('Registration failed', friendlyAuthError(e));
      setBusy(false);
    }
  };

  return (
    <Screen narrow>
      <Card style={{ padding: 20 }}>
        <Label>I am a</Label>
        <Chips options={ROLES} value={f.role} onChange={set('role')} scroll={false} />
        <Input label="Full name" value={f.name} onChangeText={set('name')} />
        <Input label="Email" value={f.email} onChangeText={set('email')} autoCapitalize="none" keyboardType="email-address" />
        <Input label="Phone" value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" />
        <Input label="Password" value={f.password} onChangeText={set('password')} secureTextEntry />
        <Input label="Confirm password" value={f.confirm} onChangeText={set('confirm')} secureTextEntry />
        <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 14 }}>
          Your account must be approved by the admin before you can use the app.
        </Text>
        <Button title="Create Account" onPress={submit} loading={busy} />
      </Card>
    </Screen>
  );
}
