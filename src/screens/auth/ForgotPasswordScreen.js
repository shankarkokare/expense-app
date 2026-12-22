import React, { useEffect, useState } from 'react';
import { View, Alert, TouchableOpacity } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { sendPasswordResetEmail } from 'firebase/auth';
import { auth } from '../../firebase';
import { requestPasswordResetOtp, resetPasswordWithOtp } from '../../services/db';
import { Screen, Card, Input, Button } from '../../components/ui';
import { colors } from '../../theme';

// Step 1: email → 6-digit code. Step 2: code + new password. Fallback: Firebase reset link.
export default function ForgotPasswordScreen({ route, navigation }) {
  const [email, setEmail] = useState(route.params?.email || '');
  const [step, setStep] = useState(1);
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState('');
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  const sendCode = async () => {
    if (!validEmail) return Alert.alert('Email', 'Enter the email address you registered with.');
    setBusy('code');
    try {
      await requestPasswordResetOtp(email.trim());
      setStep(2);
      setCooldown(60);
      Alert.alert('Check your email', `If an account exists for ${email.trim()}, a 6-digit code has been sent. Check spam too.`);
    } catch (e) {
      Alert.alert('Could not send code', `${e.message}\n\nYou can use "Email me a reset link" instead.`);
    } finally {
      setBusy('');
    }
  };

  const reset = async () => {
    if (!/^\d{6}$/.test(code)) return Alert.alert('Code', 'Enter the 6-digit code from the email.');
    if (pw.length < 6) return Alert.alert('Password', 'New password must be at least 6 characters.');
    if (pw !== pw2) return Alert.alert('Password', 'Passwords do not match.');
    setBusy('reset');
    try {
      await resetPasswordWithOtp(email.trim(), code, pw);
      Alert.alert('Password changed', 'You can now log in with your new password.', [{ text: 'Log in', onPress: () => navigation.goBack() }]);
    } catch (e) {
      Alert.alert('Reset failed', e.message);
    } finally {
      setBusy('');
    }
  };

  const sendLink = async () => {
    if (!validEmail) return Alert.alert('Email', 'Enter the email address you registered with.');
    setBusy('link');
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (e) {
      if (e.code === 'auth/too-many-requests') {
        setBusy('');
        return Alert.alert('Please wait', 'Too many requests. Try again in a few minutes.');
      }
      // other errors (e.g. no account) get the same answer, so we don't reveal who has an account
    }
    setBusy('');
    Alert.alert('Check your email', `If an account exists for ${email.trim()}, a password reset link has been sent. Open it, set a new password, then log in.`);
  };

  return (
    <Screen narrow>
      <View style={{ alignItems: 'center', marginTop: 10, marginBottom: 16 }}>
        <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="key-outline" size={30} color={colors.primary} />
        </View>
        <Text style={{ color: colors.muted, marginTop: 10, textAlign: 'center' }}>
          {step === 1 ? "Enter your email and we'll send a 6-digit code to reset your password." : `Enter the code sent to ${email.trim()} and choose a new password.`}
        </Text>
      </View>

      <Card style={{ padding: 20 }}>
        <Input
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          editable={step === 1}
          style={step === 2 ? { backgroundColor: colors.bg, color: colors.muted } : null}
        />
        {step === 1 ? (
          <Button title="Send Code" icon="mail-outline" onPress={sendCode} loading={busy === 'code'} disabled={!!busy} />
        ) : (
          <>
            <Input
              label="6-digit code"
              value={code}
              onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
              keyboardType="number-pad"
              maxLength={6}
              textContentType="oneTimeCode"
              style={{ fontSize: 22, letterSpacing: 8, textAlign: 'center' }}
            />
            <Input label="New password" value={pw} onChangeText={setPw} secureTextEntry textContentType="newPassword" />
            <Input label="Confirm new password" value={pw2} onChangeText={setPw2} secureTextEntry textContentType="newPassword" />
            <Button title="Reset Password" icon="checkmark" onPress={reset} loading={busy === 'reset'} disabled={!!busy} />
            <TouchableOpacity onPress={sendCode} disabled={cooldown > 0 || !!busy} style={{ padding: 12, alignItems: 'center' }}>
              <Text style={{ color: cooldown > 0 ? colors.muted : colors.primary, fontWeight: '600' }}>
                {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setStep(1)} style={{ alignItems: 'center' }}>
              <Text style={{ color: colors.muted }}>Use a different email</Text>
            </TouchableOpacity>
          </>
        )}
      </Card>

      <Card style={{ padding: 16 }}>
        <Text style={{ color: colors.text, fontWeight: '600', marginBottom: 8 }}>Prefer a link?</Text>
        <Button small variant="outline" icon="link-outline" title="Email me a reset link" onPress={sendLink} loading={busy === 'link'} disabled={!!busy && busy !== 'link'} />
      </Card>
    </Screen>
  );
}
