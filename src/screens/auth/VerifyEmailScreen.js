import React, { useEffect, useRef, useState } from 'react';
import { View, Alert, TouchableOpacity } from 'react-native';
import { Text, TextInput } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { sendEmailVerification } from 'firebase/auth';
import { auth } from '../../firebase';
import { useAuth } from '../../context/AuthContext';
import { sendEmailOtp, verifyEmailOtp } from '../../services/db';
import { Screen, Card, Button } from '../../components/ui';
import { colors } from '../../theme';

// Shown after login/sign-up until the email address is verified.
// Main method: 6-digit code by email. Fallback: Firebase verification link.
export default function VerifyEmailScreen() {
  const { user, refreshVerification, logout } = useAuth();
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState('');
  const [linkSent, setLinkSent] = useState(false);
  const autoSent = useRef(false);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const send = async (silent) => {
    setBusy('send');
    try {
      const r = await sendEmailOtp();
      if (r.alreadyVerified) {
        await refreshVerification();
        return;
      }
      setSentTo(r.email || user.email);
      setCooldown(60);
    } catch (e) {
      if (!silent) Alert.alert('Could not send code', `${e.message}\n\nYou can use "Send verification link" instead.`);
    } finally {
      setBusy('');
    }
  };

  // Send the first code automatically
  useEffect(() => {
    if (!autoSent.current) {
      autoSent.current = true;
      send(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const verify = async () => {
    if (!/^\d{6}$/.test(code)) return Alert.alert('Code', 'Enter the 6-digit code from the email.');
    setBusy('verify');
    try {
      await verifyEmailOtp(code);
      const ok = await refreshVerification();
      if (!ok) Alert.alert('Almost done', 'Verified. Please log out and log in again.');
    } catch (e) {
      Alert.alert('Verification failed', e.message);
    } finally {
      setBusy('');
    }
  };

  const sendLink = async () => {
    setBusy('link');
    try {
      await sendEmailVerification(auth.currentUser);
      setLinkSent(true);
      Alert.alert('Link sent', `Open the email sent to ${user.email}, tap the link, then come back and tap "I've verified".`);
    } catch (e) {
      Alert.alert('Error', e.code === 'auth/too-many-requests' ? 'Too many requests. Please wait a few minutes.' : e.message);
    } finally {
      setBusy('');
    }
  };

  const checkLink = async () => {
    setBusy('check');
    try {
      const ok = await refreshVerification();
      if (!ok) Alert.alert('Not verified yet', 'Tap the link in the email first, then try again.');
    } finally {
      setBusy('');
    }
  };

  return (
    <Screen edges={['top', 'bottom']} narrow>
      <View style={{ alignItems: 'center', marginTop: 30, marginBottom: 20 }}>
        <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="mail-unread-outline" size={36} color={colors.primary} />
        </View>
        <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text, marginTop: 14 }}>Verify your email</Text>
        <Text style={{ color: colors.muted, marginTop: 6, textAlign: 'center' }}>
          {sentTo ? `We sent a 6-digit code to ${sentTo}` : `We'll send a 6-digit code to ${user?.email}`}
        </Text>
      </View>

      <Card style={{ padding: 20 }}>
        <TextInput
          value={code}
          onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
          keyboardType="number-pad"
          maxLength={6}
          placeholder="••••••"
          placeholderTextColor="#B7C0BB"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          style={{
            fontSize: 30,
            letterSpacing: 12,
            textAlign: 'center',
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 12,
            paddingVertical: 12,
            marginBottom: 14,
            color: colors.text,
            backgroundColor: '#fff',
          }}
        />
        <Button title="Verify" icon="checkmark" onPress={verify} loading={busy === 'verify'} disabled={code.length !== 6 || !!busy} />
        <TouchableOpacity onPress={() => send(false)} disabled={cooldown > 0 || !!busy} style={{ padding: 14, alignItems: 'center' }}>
          <Text style={{ color: cooldown > 0 ? colors.muted : colors.primary, fontWeight: '600' }}>
            {busy === 'send' ? 'Sending…' : cooldown > 0 ? `Resend code in ${cooldown}s` : sentTo ? 'Resend code' : 'Send code'}
          </Text>
        </TouchableOpacity>
        <Text style={{ color: colors.muted, fontSize: 12, textAlign: 'center' }}>Check your spam folder if you don't see it.</Text>
      </Card>

      <Card style={{ padding: 16 }}>
        <Text style={{ color: colors.text, fontWeight: '600', marginBottom: 8 }}>Didn't get a code?</Text>
        <Button small variant="outline" icon="link-outline" title={linkSent ? 'Resend verification link' : 'Send verification link instead'} onPress={sendLink} loading={busy === 'link'} disabled={!!busy && busy !== 'link'} />
        {linkSent ? (
          <Button small title="I've verified, continue" icon="refresh" onPress={checkLink} loading={busy === 'check'} style={{ marginTop: 10 }} />
        ) : null}
      </Card>

      <Button title="Log Out" variant="outline" onPress={logout} />
    </Screen>
  );
}
