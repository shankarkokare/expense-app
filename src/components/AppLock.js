import React, { useEffect, useRef, useState } from 'react';
import { View, TouchableOpacity, Modal, AppState, Vibration } from 'react-native';
import { Text } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { lockSettings, checkMpin, askBiometric, biometricKind, clearQuickLogin, justLoggedIn } from '../services/appLock';
import { colors } from '../theme';

const RELOCK_AFTER = 60 * 1000; // lock again after a minute in the background
const MAX_TRIES = 5;

// Locks the app with MPIN / fingerprint / Face ID when it opens or comes back after a minute.
export default function AppLock({ profile }) {
  const { logout } = useAuth();
  const insets = useSafeAreaInsets();
  const [locked, setLocked] = useState(false);
  const [settings, setSettings] = useState({ hasMpin: false, biometric: false });
  const [kind, setKind] = useState(null);
  const [pin, setPin] = useState('');
  const [tries, setTries] = useState(0);
  const [err, setErr] = useState('');
  const bgAt = useRef(0);

  const tryBio = async (s = settings) => {
    if (!s.biometric) return;
    if (await askBiometric()) unlock();
  };
  const lockIfOn = async () => {
    if (justLoggedIn()) return;
    const s = await lockSettings(profile.id);
    setSettings(s);
    if (s.hasMpin || s.biometric) {
      setPin('');
      setErr('');
      setLocked(true);
      setTimeout(() => tryBio(s), 350);
    }
  };
  const unlock = () => {
    setLocked(false);
    setPin('');
    setTries(0);
    setErr('');
  };

  useEffect(() => {
    biometricKind().then(setKind);
    lockIfOn();
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background') bgAt.current = Date.now();
      if (st === 'active' && bgAt.current && Date.now() - bgAt.current > RELOCK_AFTER) lockIfOn();
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id]);

  const press = async (d) => {
    if (d === 'del') return setPin((p) => p.slice(0, -1));
    const next = (pin + d).slice(0, 4);
    setPin(next);
    setErr('');
    if (next.length === 4) {
      if (await checkMpin(profile.id, next)) return unlock();
      Vibration.vibrate(200);
      const t = tries + 1;
      setTries(t);
      setPin('');
      if (t >= MAX_TRIES) {
        setLocked(false);
        clearQuickLogin();
        logout();
      } else setErr(`Wrong MPIN · ${MAX_TRIES - t} tr${MAX_TRIES - t === 1 ? 'y' : 'ies'} left`);
    }
  };

  if (!locked) return null;
  const first = (profile.name || '').split(' ')[0];
  return (
    <Modal visible animationType="fade" statusBarTranslucent onRequestClose={() => {}}>
      <LockView
        title={`Welcome back${first ? `, ${first}` : ''}`}
        settings={settings}
        kind={kind}
        pin={pin}
        err={err}
        onKey={press}
        onBio={() => tryBio()}
        footer="Forgot MPIN? Log in with password"
        onFooter={() => {
          setLocked(false);
          clearQuickLogin();
          logout();
        }}
      />
    </Modal>
  );
}

// The MPIN pad / fingerprint screen (unlocks the app, and logs in quickly on a phone used before)
export function LockView({ title, settings, kind, pin, err, onKey, onBio, footer, onFooter, busy }) {
  const insets = useSafeAreaInsets();
  const bioIcon = kind === 'face' ? 'scan' : 'finger-print';
  const Key = ({ k, children }) => (
    <TouchableOpacity onPress={() => onKey(k)} disabled={busy} activeOpacity={0.6} style={{ width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: k === 'del' ? 'transparent' : 'rgba(255,255,255,0.14)', margin: 9 }}>
      {children || <Text style={{ color: '#fff', fontSize: 28, fontWeight: '600' }}>{k}</Text>}
    </TouchableOpacity>
  );
  return (
    <View style={{ flex: 1, backgroundColor: colors.primaryDark || '#14603F', alignItems: 'center', paddingTop: insets.top + 60, paddingBottom: insets.bottom + 24 }}>
      <View style={{ width: 70, height: 70, borderRadius: 35, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="lock-closed" size={30} color="#fff" />
      </View>
      <Text style={{ color: '#fff', fontSize: 22, fontWeight: '800', marginTop: 16 }}>{title}</Text>
      <Text style={{ color: 'rgba(255,255,255,0.8)', marginTop: 4 }}>
        {settings.hasMpin ? (settings.biometric ? `Enter your MPIN or use ${kind === 'face' ? 'Face ID' : 'fingerprint'}` : 'Enter your 4-digit MPIN') : `Use ${kind === 'face' ? 'Face ID' : 'fingerprint'} to unlock`}
      </Text>
      {settings.hasMpin ? (
        <>
          <View style={{ flexDirection: 'row', marginTop: 28, marginBottom: 8 }}>
            {[0, 1, 2, 3].map((i) => (
              <View key={i} style={{ width: 16, height: 16, borderRadius: 8, marginHorizontal: 10, backgroundColor: i < pin.length ? '#fff' : 'transparent', borderWidth: 2, borderColor: '#fff' }} />
            ))}
          </View>
          <Text style={{ color: '#FFD0D0', height: 20, fontWeight: '600' }}>{busy ? 'Logging in…' : err}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', width: 282, justifyContent: 'center', marginTop: 10 }}>
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((k) => (
              <Key key={k} k={k} />
            ))}
            {settings.biometric && kind ? (
              <TouchableOpacity onPress={onBio} style={{ width: 76, height: 76, alignItems: 'center', justifyContent: 'center', margin: 9 }} accessibilityLabel="Use fingerprint or Face ID">
                <Ionicons name={bioIcon} size={30} color="#fff" />
              </TouchableOpacity>
            ) : (
              <View style={{ width: 76, height: 76, margin: 9 }} />
            )}
            <Key k="0" />
            <Key k="del">
              <Ionicons name="backspace-outline" size={26} color="#fff" />
            </Key>
          </View>
        </>
      ) : (
        <TouchableOpacity onPress={onBio} style={{ marginTop: 50, alignItems: 'center' }}>
          <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={bioIcon} size={48} color="#fff" />
          </View>
          <Text style={{ color: '#fff', marginTop: 12, fontWeight: '700' }}>{busy ? 'Logging in…' : err || 'Tap to unlock'}</Text>
        </TouchableOpacity>
      )}
      <View style={{ flex: 1 }} />
      <TouchableOpacity onPress={onFooter}>
        <Text style={{ color: 'rgba(255,255,255,0.85)', fontWeight: '700' }}>{footer}</Text>
      </TouchableOpacity>
    </View>
  );
}
