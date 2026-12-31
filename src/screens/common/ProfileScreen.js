import React, { useEffect, useState } from 'react';
import { Alert, View, TouchableOpacity, Switch } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../theme';
import { lockSettings, setMpin, clearMpin, setBiometric, biometricKind, askBiometric, updateQuickPassword } from '../../services/appLock';
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth';
import { auth } from '../../firebase';
import { APP_BUILD, APP_BUILD_NOTE } from '../../version';
import { useAuth } from '../../context/AuthContext';
import { updateMyProfile, setMyLanguage } from '../../services/db';
import { LANGS, getLang, setLang } from '../../i18n';
import { Screen, Card, Input, Button, Field } from '../../components/ui';
import VoiceSettings from '../../components/VoiceSettings';

const ROLE_LABEL = { admin: 'Admin', supervisor: 'Supervisor', user: 'User' };

// rows for the Profile page (outside the screen so inputs keep focus while typing)
function Row({ icon, color, title, value, right, onPress, last, expanded }) {
return (
  <TouchableOpacity disabled={!onPress} onPress={onPress} activeOpacity={0.7} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: last ? 0 : 1, borderBottomColor: '#F0F3F1' }}>
    <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: color + '16', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
      <Ionicons name={icon} size={17} color={color} />
    </View>
    <Text style={{ flex: 1, fontSize: 14, fontWeight: '700', color: colors.text }}>{title}</Text>
    {right || (
      <>
        {value ? <Text style={{ color: colors.muted, fontSize: 13, marginRight: 4 }}>{value}</Text> : null}
        {onPress ? <Ionicons name={expanded ? 'chevron-down' : 'chevron-forward'} size={16} color="#B5BDB9" /> : null}
      </>
    )}
  </TouchableOpacity>
);
}
function Group({ title, children }) {
return (
  <>
    <Text style={{ fontSize: 11, fontWeight: '800', color: '#9AA39F', letterSpacing: 0.6, marginTop: 20, marginBottom: 6 }}>{title}</Text>
    <View style={{ backgroundColor: '#fff', borderRadius: 20, paddingHorizontal: 16, shadowColor: '#0B3D2A', shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2 }}>{children}</View>
  </>
);
}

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
  const [open, setOpen] = useState(null);
  const [lock, setLock] = useState({ hasMpin: false, biometric: false });
  const [bioKind, setBioKind] = useState(null);
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const loadLock = () => lockSettings(profile.id).then(setLock);
  useEffect(() => {
    loadLock();
    biometricKind().then(setBioKind);
  }, [profile.id]);
  const saveMpin = async () => {
    if (!/^\d{4}$/.test(p1)) return Alert.alert('MPIN', 'Enter 4 digits.');
    if (p1 !== p2) return Alert.alert('MPIN', 'The two MPINs do not match.');
    await setMpin(profile.id, p1);
    setP1('');
    setP2('');
    setOpen(null);
    loadLock();
    Alert.alert('MPIN set', 'The app will ask for it when it opens.');
  };
  const toggleBio = async (on) => {
    if (on && !(await askBiometric('Turn on ' + (bioKind === 'face' ? 'Face ID' : 'fingerprint')))) return;
    await setBiometric(profile.id, on);
    loadLock();
  };

  const changePassword = async () => {
    if (!cur) return Alert.alert('Current password', 'Enter your current password.');
    if (npw.length < 6) return Alert.alert('New password', 'Must be at least 6 characters.');
    if (npw !== npw2) return Alert.alert('New password', 'Passwords do not match.');
    setPwBusy(true);
    try {
      const u = auth.currentUser;
      await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, cur));
      await updatePassword(u, npw);
      updateQuickPassword(u.uid, npw);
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

  // ---- row helpers (Profile 1 design) ----
  const initials = (profile.name || '?')
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  const toggle = (k) => setOpen(open === k ? null : k);
  const bioName = bioKind === 'face' ? 'Face ID' : 'Fingerprint';

  return (
    <Screen narrow>
      {/* green header */}
      <View style={{ backgroundColor: colors.primary, borderRadius: 26, padding: 22, alignItems: 'center', overflow: 'hidden', shadowColor: colors.primary, shadowOpacity: 0.25, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 6 }}>
        <View style={{ position: 'absolute', right: -40, top: -50, width: 160, height: 160, borderRadius: 80, backgroundColor: 'rgba(255,255,255,0.09)' }} />
        <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: 'rgba(255,255,255,0.18)', borderWidth: 3, borderColor: 'rgba(255,255,255,0.5)', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#fff', fontSize: 26, fontWeight: '800' }}>{initials}</Text>
        </View>
        <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800', marginTop: 10 }}>{profile.name}</Text>
        <Text style={{ color: 'rgba(255,255,255,0.9)', fontSize: 12 }}>
          {ROLE_LABEL[profile.role]} · {profile.email}
        </Text>
        <TouchableOpacity onPress={() => toggle('edit')} style={{ marginTop: 12, backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 6 }}>
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>{open === 'edit' ? 'Close' : 'Edit profile'}</Text>
        </TouchableOpacity>
      </View>

      {open === 'edit' ? (
        <Card style={{ padding: 18, marginTop: 14 }}>
          <Input label="Name" value={name} onChangeText={setName} />
          <Input label="Phone (used for calls)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          <Input label="UPI ID (to receive money)" value={upiId} onChangeText={setUpiId} autoCapitalize="none" placeholder="e.g. 9876543210@ybl" />
          <Button title="Save" onPress={save} loading={busy} />
        </Card>
      ) : null}

      <Group title="LANGUAGE">
        <View style={{ flexDirection: 'row', paddingVertical: 10 }}>
          {LANGS.map((l) => {
            const on = (profile.language || getLang()) === l.key;
            return (
              <TouchableOpacity
                key={l.key}
                activeOpacity={0.85}
                onPress={() => {
                  if (on) return;
                  setLang(l.key);
                  setMyLanguage(profile.id, l.key).catch((e) => Alert.alert('Could not save', e.message));
                }}
                style={{ flex: 1, marginRight: l.key === 'en' ? 8 : 0, borderRadius: 14, paddingVertical: 12, alignItems: 'center', backgroundColor: on ? colors.primary : '#F1F5F2', borderWidth: on ? 0 : 1, borderColor: '#E3E7E4' }}
              >
                <Text style={{ color: on ? '#fff' : colors.text, fontWeight: '800', fontSize: 16 }}>{l.key === 'en' ? 'English' : 'मराठी'}</Text>
                <Text style={{ color: on ? 'rgba(255,255,255,0.85)' : colors.muted, fontSize: 11 }}>{l.key === 'en' ? 'App and reports in English' : 'ॲप आणि अहवाल मराठीत'}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </Group>

      <Group title="SECURITY">
        <Row icon="lock-closed" color="#5E35B1" title="MPIN" value={lock.hasMpin ? 'On' : 'Off'} expanded={open === 'MPIN'} onPress={() => toggle('MPIN')} />
        {open === 'MPIN' ? (
          <View style={{ paddingVertical: 8 }}>
            <Input label={lock.hasMpin ? 'New 4-digit MPIN' : '4-digit MPIN'} value={p1} onChangeText={(v) => setP1(v.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" secureTextEntry maxLength={4} />
            <Input label="Enter it again" value={p2} onChangeText={(v) => setP2(v.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" secureTextEntry maxLength={4} />
            <View style={{ flexDirection: 'row' }}>
              <Button title="Save MPIN" icon="checkmark" onPress={saveMpin} style={{ flex: 1, marginRight: lock.hasMpin ? 8 : 0 }} />
              {lock.hasMpin ? <Button title="Turn off" variant="danger" onPress={() => clearMpin(profile.id).then(loadLock).then(() => setOpen(null))} style={{ flex: 1 }} /> : null}
            </View>
          </View>
        ) : null}
        <Row
          icon={bioKind === 'face' ? 'scan' : 'finger-print'}
          color={colors.primary}
          title={bioName}
          right={<Switch value={lock.biometric} disabled={!bioKind} onValueChange={toggleBio} trackColor={{ true: colors.primary }} />}
        />
        <Row icon="key" color="#455A64" title="Change password" expanded={open === 'Change password'} onPress={() => toggle('Change password')} last={open !== 'Change password'} />
        {open === 'Change password' ? (
          <View style={{ paddingVertical: 8 }}>
            <Input label="Current password" value={cur} onChangeText={setCur} secureTextEntry />
            <Input label="New password" value={npw} onChangeText={setNpw} secureTextEntry />
            <Input label="Confirm new password" value={npw2} onChangeText={setNpw2} secureTextEntry />
            <Button title="Change Password" icon="key-outline" variant="outline" onPress={changePassword} loading={pwBusy} />
          </View>
        ) : null}
      </Group>
      {!bioKind ? <Text style={{ color: colors.muted, fontSize: 11, marginTop: 6 }}>To use fingerprint or Face ID, set it up in your phone's settings first.</Text> : null}

      <Group title="PREFERENCES">
        <Row icon="mic" color="#E8710A" title="Voice assistant" value="Settings" expanded={open === 'Voice assistant'} onPress={() => toggle('Voice assistant')} last={open !== 'Voice assistant'} />
        {open === 'Voice assistant' ? (
          <View style={{ marginHorizontal: -16 }}>
            <VoiceSettings profile={profile} />
          </View>
        ) : null}
      </Group>

      <TouchableOpacity
        onPress={() =>
          Alert.alert('Log out?', 'You will need your MPIN, fingerprint or password to log in again.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Log out', style: 'destructive', onPress: logout },
          ])
        }
        activeOpacity={0.8} style={{ marginTop: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FDECEA', borderRadius: 16, paddingVertical: 13 }}>
        <Ionicons name="log-out-outline" size={18} color={colors.danger} style={{ marginRight: 8 }} />
        <Text style={{ color: colors.danger, fontWeight: '800', fontSize: 14 }}>Log out</Text>
      </TouchableOpacity>
      <Text style={{ color: '#6B7570', fontSize: 12, textAlign: 'center', marginTop: 16 }}>
        App build {APP_BUILD}
        {'\n'}
        {APP_BUILD_NOTE}
      </Text>
    </Screen>
  );
}
