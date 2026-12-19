import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Alert, TouchableOpacity, Image } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { signInWithEmailAndPassword, signInWithCustomToken } from 'firebase/auth';
import { auth } from '../../firebase';
import { adminExists, requestLoginOtp, loginWithOtp } from '../../services/db';
import { Screen, Input, Button, Card, Chips } from '../../components/ui';
import { colors } from '../../theme';
import { friendlyAuthError } from '../../utils/format';
import { APP_BUILD } from '../../version';

// Plain reason when the email-code service isn't reachable or set up
function otpError(e) {
  const code = String((e && e.code) || '').replace('functions/', '');
  if (code === 'not-found' || code === 'unimplemented')
    return 'Login by email code is not switched on yet (the server part is not installed). Please log in with your password for now.';
  if (code === 'unavailable' || code === 'deadline-exceeded')
    return 'Could not reach the server. Check the internet connection and try again.';
  if (code === 'internal' && (!e.message || e.message === 'internal'))
    return 'The server could not send the code (email sending is not set up). Please log in with your password.';
  return (e && e.message) || 'Something went wrong. Please try again.';
}

export default function LoginScreen({ navigation }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [hasAdmin, setHasAdmin] = useState(true);
  const [method, setMethod] = useState('password'); // 'password' | 'code'
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const sendCode = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return Alert.alert('Email', 'Enter the email address you registered with.');
    setBusy(true);
    try {
      await requestLoginOtp(email.trim());
      setCodeSent(true);
      setCooldown(60);
      Alert.alert('Code sent', `If ${email.trim()} has an account, a 6-digit login code is on its way. Check spam too.`);
    } catch (e) {
      Alert.alert('Could not send code', otpError(e));
    } finally {
      setBusy(false);
    }
  };

  const codeLogin = async () => {
    if (!/^\d{6}$/.test(code.trim())) return Alert.alert('Code', 'Enter the 6-digit code from the email.');
    setBusy(true);
    try {
      const { token } = await loginWithOtp(email.trim(), code.trim());
      await signInWithCustomToken(auth, token);
    } catch (e) {
      Alert.alert('Login failed', otpError(e));
    } finally {
      setBusy(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      adminExists().then(setHasAdmin).catch(() => {});
    }, [])
  );

  const login = async () => {
    if (!email || !password) return Alert.alert('Missing details', 'Enter your email and password.');
    setBusy(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (e) {
      Alert.alert('Login failed', friendlyAuthError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={['top', 'bottom']} narrow>
      <View style={{ alignItems: 'center', marginTop: 40, marginBottom: 28 }}>
        <Image source={require('../../../assets/logo.png')} style={{ width: 96, height: 96, borderRadius: 24 }} />
        <Text style={{ fontSize: 26, fontWeight: '800', marginTop: 14, color: colors.text }}>Expense Manager</Text>
        <Text style={{ color: colors.muted, marginTop: 4 }}>Home · Farm · Child · Other expenses</Text>
      </View>

      <Card style={{ padding: 20 }}>
        <Chips
          options={[
            { key: 'password', label: 'Password', icon: 'key-outline' },
            { key: 'code', label: 'Email code (OTP)', icon: 'mail-outline' },
          ]}
          value={method}
          onChange={setMethod}
          scroll={false}
        />
        <Input label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="you@example.com" />
        {method === 'password' ? (
          <>
            <Input label="Password" value={password} onChangeText={setPassword} secureTextEntry placeholder="••••••" />
            <TouchableOpacity onPress={() => navigation.navigate('ForgotPassword', { email: email.trim() })} style={{ alignSelf: 'flex-end', marginTop: -6, marginBottom: 14 }}>
              <Text style={{ color: colors.primary, fontWeight: '600' }}>Forgot password?</Text>
            </TouchableOpacity>
            <Button title="Log In" onPress={login} loading={busy} />
          </>
        ) : codeSent ? (
          <>
            <Input label="6-digit code" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} placeholder="123456" />
            <Button title="Log In with Code" icon="log-in-outline" onPress={codeLogin} loading={busy} />
            <TouchableOpacity disabled={cooldown > 0 || busy} onPress={sendCode} style={{ alignSelf: 'center', marginTop: 12 }}>
              <Text style={{ color: cooldown > 0 ? colors.muted : colors.primary, fontWeight: '600' }}>{cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}</Text>
            </TouchableOpacity>
          </>
        ) : (
          <Button title="Send Login Code" icon="mail-outline" onPress={sendCode} loading={busy} />
        )}
      </Card>

      <TouchableOpacity onPress={() => navigation.navigate('Register')} style={{ padding: 14, alignItems: 'center' }}>
        <Text style={{ color: colors.muted }}>
          New supervisor or user? <Text style={{ color: colors.primary, fontWeight: '700' }}>Create account</Text>
        </Text>
      </TouchableOpacity>

      {!hasAdmin ? (
        <Button title="First-time setup: Create Admin" variant="outline" icon="shield-checkmark-outline" onPress={() => navigation.navigate('AdminSetup')} />
      ) : null}
      <Text style={{ color: colors.muted, fontSize: 12, textAlign: 'center', marginTop: 24 }}>Build {APP_BUILD}</Text>
    </Screen>
  );
}
