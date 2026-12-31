import React, { useCallback, useEffect, useState } from 'react';
import { View, Alert, TouchableOpacity, ScrollView, KeyboardAvoidingView, Platform, ActivityIndicator, Dimensions } from 'react-native';
import { Text, TextInput } from '../../i18n/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import Svg, { Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { signInWithEmailAndPassword, signInWithCustomToken } from 'firebase/auth';
import { auth } from '../../firebase';
import { adminExists, requestLoginOtp, loginWithOtp } from '../../services/db';
import { colors } from '../../theme';
import { friendlyAuthError } from '../../utils/format';
import { APP_BUILD } from '../../version';
import { getQuickLogin, saveQuickLogin, clearQuickLogin, checkMpin, askBiometric, biometricKind, markJustLoggedIn, takeLoggedOut } from '../../services/appLock';
import { LockView } from '../../components/AppLock';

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
  // a phone used before: MPIN / fingerprint instead of the password
  const [quick, setQuick] = useState(null);
  const [qPin, setQPin] = useState('');
  const [qErr, setQErr] = useState('');
  const [qTries, setQTries] = useState(0);
  const [qBusy, setQBusy] = useState(false);
  const [kind, setKind] = useState(null);
  useEffect(() => {
    const afterLogout = takeLoggedOut();
    getQuickLogin().then((q) => {
      if (!q) return;
      setQuick(q);
      setEmail(q.email);
      biometricKind().then(setKind);
      if (q.settings.biometric && !afterLogout) setTimeout(() => quickBio(q), 400);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const quickSignIn = async (q) => {
    setQBusy(true);
    try {
      markJustLoggedIn();
      await signInWithEmailAndPassword(auth, q.email, q.password);
    } catch (e) {
      const c = String((e && e.code) || '');
      setQBusy(false);
      if (/wrong-password|invalid-credential|user-not-found|user-disabled/.test(c)) {
        clearQuickLogin();
        setQuick(null);
        Alert.alert('Log in with password', 'Your password was changed. Please log in with the new password once.');
      } else setQErr(friendlyAuthError(e));
    }
  };
  const quickBio = async (q = quick) => {
    if (q && q.settings.biometric && (await askBiometric('Log in to My Family Manager'))) quickSignIn(q);
  };
  const quickKey = async (d) => {
    if (d === 'del') return setQPin((p) => p.slice(0, -1));
    const next = (qPin + d).slice(0, 4);
    setQPin(next);
    setQErr('');
    if (next.length < 4) return;
    if (await checkMpin(quick.uid, next)) return quickSignIn(quick);
    const t = qTries + 1;
    setQTries(t);
    setQPin('');
    if (t >= 5) {
      clearQuickLogin();
      setQuick(null);
      Alert.alert('Too many tries', 'Please log in with your password.');
    } else setQErr(`Wrong MPIN · ${5 - t} tr${5 - t === 1 ? 'y' : 'ies'} left`);
  };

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
      markJustLoggedIn();
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      // remember this phone: next time the MPIN / fingerprint is enough
      saveQuickLogin(cred.user.uid, email.trim(), password);
    } catch (e) {
      Alert.alert('Login failed', friendlyAuthError(e));
    } finally {
      setBusy(false);
    }
  };

  const insets = useSafeAreaInsets();
  const { width, height } = Dimensions.get('window');
  if (quick)
    return (
      <View style={{ flex: 1 }}>
        <StatusBar style="light" />
        <LockView
          title="Welcome back"
          settings={quick.settings}
          kind={kind}
          pin={qPin}
          err={qErr}
          busy={qBusy}
          onKey={quickKey}
          onBio={() => quickBio()}
          footer="Log in with password instead"
          onFooter={() => setQuick(null)}
        />
      </View>
    );
  return (
    <View style={{ flex: 1, backgroundColor: '#0B3D2A' }}>
      <StatusBar style="light" />
      {/* deep green gradient */}
      <Svg width={width} height={height} style={{ position: 'absolute', top: 0, left: 0 }}>
        <Defs>
          <LinearGradient id="bg" x1="0" y1="0" x2="0.35" y2="1">
            <Stop offset="0" stopColor="#0B3D2A" />
            <Stop offset="0.45" stopColor="#14603F" />
            <Stop offset="1" stopColor="#1B7F5A" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width={width} height={height} fill="url(#bg)" />
      </Svg>
      {/* floating section icons */}
      {FLOAT.map((f) => (
        <View key={f.icon} style={{ position: 'absolute', left: f.x * width, top: insets.top + f.y, width: f.s, height: f.s, borderRadius: f.s * 0.32, backgroundColor: f.c, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: `${f.r}deg` }], elevation: 6, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } }}>
          <Ionicons name={f.icon} size={f.s * 0.46} color="#fff" />
        </View>
      ))}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 90, paddingBottom: insets.bottom + 16, paddingHorizontal: 20, maxWidth: 520, width: '100%', alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
          <View style={{ alignItems: 'center' }}>
            <View style={{ width: 80, height: 80, borderRadius: 26, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', elevation: 8, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } }}>
              <Ionicons name="home-outline" size={38} color="#14603F" />
            </View>
            <Text style={{ fontSize: 28, fontWeight: '800', marginTop: 18, color: '#fff' }}>My Family Manager</Text>
            <Text style={{ color: 'rgba(255,255,255,0.8)', marginTop: 4, textAlign: 'center' }}>Everything your family spends, plans and owns</Text>
          </View>
          <View style={{ flex: 1, minHeight: 150 }} />

          <View style={{ backgroundColor: 'rgba(255,255,255,0.10)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)', borderRadius: 28, padding: 18 }}>
            <View style={{ flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 14, padding: 4, marginBottom: 12 }}>
              {[
                ['password', 'Password'],
                ['code', 'Email code'],
              ].map(([k, l]) => (
                <TouchableOpacity key={k} onPress={() => setMethod(k)} style={{ flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 11, backgroundColor: method === k ? '#fff' : 'transparent' }}>
                  <Text style={{ fontWeight: '800', fontSize: 13, color: method === k ? '#14603F' : 'rgba(255,255,255,0.8)' }}>{l}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <GlassInput icon="mail-outline" label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="you@example.com" />
            {method === 'password' ? (
              <>
                <GlassInput icon="lock-closed-outline" label="Password" value={password} onChangeText={setPassword} secureTextEntry placeholder="••••••" onSubmitEditing={login} returnKeyType="go" />
                <WhiteButton title="Log in" onPress={login} busy={busy} />
              </>
            ) : codeSent ? (
              <>
                <GlassInput icon="keypad-outline" label="6-digit code" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} placeholder="123456" />
                <WhiteButton title="Log in with code" onPress={codeLogin} busy={busy} />
                <TouchableOpacity disabled={cooldown > 0 || busy} onPress={sendCode} style={{ alignSelf: 'center', marginTop: 10 }}>
                  <Text style={{ color: cooldown > 0 ? 'rgba(255,255,255,0.6)' : '#fff', fontWeight: '700' }}>{cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}</Text>
                </TouchableOpacity>
              </>
            ) : (
              <WhiteButton title="Send login code" onPress={sendCode} busy={busy} />
            )}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 }}>
              <TouchableOpacity onPress={() => navigation.navigate('ForgotPassword', { email: email.trim() })} hitSlop={8}>
                <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 13 }}>Forgot password?</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => navigation.navigate('Register')} hitSlop={8}>
                <Text style={{ color: '#fff', fontSize: 13, fontWeight: '800' }}>Create account</Text>
              </TouchableOpacity>
            </View>
          </View>

          {!hasAdmin ? (
            <TouchableOpacity onPress={() => navigation.navigate('AdminSetup')} style={{ marginTop: 14, alignSelf: 'center', flexDirection: 'row', alignItems: 'center' }}>
              <Ionicons name="shield-checkmark-outline" size={16} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: '700', marginLeft: 6 }}>First-time setup: Create Admin</Text>
            </TouchableOpacity>
          ) : null}
          <Text style={{ color: 'rgba(255,255,255,0.55)', fontSize: 11, textAlign: 'center', marginTop: 16 }}>Build {APP_BUILD}</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const FLOAT = [
  { icon: 'cash-outline', c: '#E8710A', x: 0.08, y: 24, s: 52, r: -8 },
  { icon: 'airplane-outline', c: '#0E7C9C', x: 0.74, y: 10, s: 58, r: 8 },
  { icon: 'leaf-outline', c: '#7CB342', x: 0.43, y: 0, s: 38, r: -6 },
  { icon: 'trending-up', c: '#5E35B1', x: 0.12, y: 290, s: 46, r: -6 },
  { icon: 'calendar-outline', c: '#D81B60', x: 0.45, y: 335, s: 40, r: 6 },
  { icon: 'diamond-outline', c: '#B8860B', x: 0.76, y: 305, s: 40, r: 8 },
];

function GlassInput({ icon, label, ...props }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 8, marginBottom: 10 }}>
      <Ionicons name={icon} size={18} color="rgba(255,255,255,0.75)" />
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={{ fontSize: 11, color: 'rgba(255,255,255,0.7)' }}>{label}</Text>
        <TextInput {...props} placeholderTextColor="rgba(255,255,255,0.4)" style={{ color: '#fff', fontSize: 15, fontWeight: '600', paddingVertical: 2 }} />
      </View>
    </View>
  );
}

function WhiteButton({ title, onPress, busy }) {
  return (
    <TouchableOpacity onPress={onPress} disabled={busy} activeOpacity={0.85} style={{ backgroundColor: '#fff', borderRadius: 16, paddingVertical: 15, alignItems: 'center', marginTop: 4 }}>
      {busy ? <ActivityIndicator color="#14603F" /> : <Text style={{ color: '#14603F', fontSize: 15, fontWeight: '800' }}>{title}</Text>}
    </TouchableOpacity>
  );
}
