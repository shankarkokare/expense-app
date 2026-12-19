import React, { useState } from 'react';
import { Alert, Text } from 'react-native';
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth';
import { auth } from '../../firebase';
import { APP_BUILD, APP_BUILD_NOTE } from '../../version';
import { useAuth } from '../../context/AuthContext';
import { updateMyProfile } from '../../services/db';
import { Screen, Card, Input, Button, Field } from '../../components/ui';
import VoiceSettings from '../../components/VoiceSettings';
import AppLockSettings from '../../components/AppLockSettings';

const ROLE_LABEL = { admin: 'Admin', supervisor: 'Supervisor', user: 'User' };

export default function ProfileScreen() {
  const { profile, logout } = useAuth();
  const [name, setName] = useState(profile.name);
  const [phone, setPhone] = useState(profile.phone || '');
  const [upiId, setUpiId] = useState(profile.upiId || '');
  const [busy, setBusy] = useState(false);
  const [cur, setCur] = useState('');
  const [npw, setNpw] = useState('');
  const [npw2, setNpw2] = useState('');
  const [pwBusy, setPwBusy] = useState(false);

  const changePassword = async () => {
    if (!cur) return Alert.alert('Current password', 'Enter your current password.');
    if (npw.length < 6) return Alert.alert('New password', 'Must be at least 6 characters.');
    if (npw !== npw2) return Alert.alert('New password', 'Passwords do not match.');
    setPwBusy(true);
    try {
      const u = auth.currentUser;
      await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, cur));
      await updatePassword(u, npw);
      setCur('');
      setNpw('');
      setNpw2('');
      Alert.alert('Done', 'Your password has been changed.');
    } catch (e) {
      const c = e.code || '';
      Alert.alert(
        'Could not change password',
        c.includes('wrong-password') || c.includes('invalid-credential') ? 'Current password is incorrect.' : c.includes('too-many-requests') ? 'Too many attempts. Try again later.' : e.message
      );
    } finally {
      setPwBusy(false);
    }
  };

  const save = async () => {
    if (!name.trim()) return Alert.alert('Name required');
    setBusy(true);
    try {
      await updateMyProfile(profile.id, { name: name.trim(), phone: phone.trim(), upiId });
      Alert.alert('Saved');
    } catch (e) {
      Alert.alert('Error', e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen narrow>
      <Card>
        <Field label="Email" value={profile.email} />
        <Field label="Role" value={ROLE_LABEL[profile.role]} />
      </Card>
      <Card style={{ padding: 18 }}>
        <Input label="Name" value={name} onChangeText={setName} />
        <Input label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
        <Input label="UPI ID (to receive money)" value={upiId} onChangeText={setUpiId} autoCapitalize="none" placeholder="e.g. 9876543210@ybl" />
        <Button title="Save" onPress={save} loading={busy} />
      </Card>
      <AppLockSettings profile={profile} />
      <VoiceSettings profile={profile} />
      <Card style={{ padding: 18 }}>
        <Text style={{ fontWeight: '700', color: '#1A1F1C', marginBottom: 10 }}>Change password</Text>
        <Input label="Current password" value={cur} onChangeText={setCur} secureTextEntry />
        <Input label="New password" value={npw} onChangeText={setNpw} secureTextEntry />
        <Input label="Confirm new password" value={npw2} onChangeText={setNpw2} secureTextEntry />
        <Button title="Change Password" icon="key-outline" variant="outline" onPress={changePassword} loading={pwBusy} />
      </Card>
      <Button title="Log Out" variant="danger" icon="log-out-outline" onPress={logout} />
      <Text style={{ color: '#6B7570', fontSize: 12, textAlign: 'center', marginTop: 16 }}>App build {APP_BUILD}{'\n'}{APP_BUILD_NOTE}</Text>
    </Screen>
  );
}
