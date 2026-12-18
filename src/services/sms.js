import { useEffect, useRef } from 'react';
import { AppState, PermissionsAndroid, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SmsReader from '../../modules/sms-reader';
import { parseBankSms } from '../utils/bankSms';
import { createBankTxn } from './db';

// True only in an Android build that includes the native SMS module (not iOS, not Expo Go).
export const smsSupported = !!SmsReader;

const K = (uid) => ({
  last: `sms_last_${uid}`, // newest SMS timestamp already processed
  at: `sms_synced_at_${uid}`, // when we last synced
  auto: `sms_auto_${uid}`, // '0' = auto sync off
});

export async function hasSmsPermission() {
  if (!smsSupported) return false;
  return PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_SMS);
}

export async function requestSmsPermission() {
  if (!smsSupported) return false;
  const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_SMS, {
    title: 'Read bank SMS',
    message:
      'Allow the app to read bank transaction SMS so payments are added automatically for admin approval. Personal messages are ignored and never uploaded.',
    buttonPositive: 'Allow',
    buttonNegative: 'Not now',
  });
  return r === PermissionsAndroid.RESULTS.GRANTED;
}

export async function getSyncInfo(uid) {
  const k = K(uid);
  const [at, auto] = await Promise.all([AsyncStorage.getItem(k.at), AsyncStorage.getItem(k.auto)]);
  return { lastSyncedAt: at ? Number(at) : null, auto: auto !== '0' };
}
export const setAutoSync = (uid, on) => AsyncStorage.setItem(K(uid).auto, on ? '1' : '0');

/**
 * Reads new SMS since last sync (first time: last `firstDays` days), keeps only bank debit
 * alerts, and uploads them as pending bank transactions. Only parsed debit SMS leave the phone.
 */
export async function syncBankSms(profile, { firstDays = 30 } = {}) {
  if (!smsSupported) throw new Error('SMS reading is only available in the Android app.');
  if (!(await hasSmsPermission())) throw new Error('SMS permission not granted.');
  const k = K(profile.id);
  const saved = Number(await AsyncStorage.getItem(k.last));
  const since = saved || Date.now() - firstDays * 86400000;

  const msgs = await SmsReader.getMessages(since, 1000);
  msgs.sort((a, b) => a.date - b.date); // oldest first, so the checkpoint only moves forward

  let found = 0;
  let added = 0;
  let checkpoint = since;
  try {
    for (const m of msgs) {
      const t = parseBankSms(m.body, m.address, m.date);
      if (t) {
        found += 1;
        if (await createBankTxn(profile, t, 'sms')) added += 1;
      }
      checkpoint = Math.max(checkpoint, m.date);
    }
  } finally {
    await AsyncStorage.setItem(k.last, String(checkpoint));
    await AsyncStorage.setItem(k.at, String(Date.now()));
  }
  return { scanned: msgs.length, found, added };
}

// Silent sync when the app opens / comes to the foreground (Android, permission already granted).
export function useAutoSmsSync(profile) {
  const running = useRef(false);
  useEffect(() => {
    if (!smsSupported || !profile || profile.status !== 'approved') return undefined;
    const run = async () => {
      if (running.current) return;
      running.current = true;
      try {
        const info = await getSyncInfo(profile.id);
        const stale = !info.lastSyncedAt || Date.now() - info.lastSyncedAt > 10 * 60 * 1000;
        if (info.auto && stale && (await hasSmsPermission())) await syncBankSms(profile);
      } catch (e) {
        console.warn('Auto SMS sync failed', e.message);
      } finally {
        running.current = false;
      }
    };
    run();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && run());
    return () => sub.remove();
  }, [profile?.id, profile?.status]);
}

export const isAndroid = Platform.OS === 'android';

/**
 * Reads the phone's recent SMS right now (nothing is uploaded) so a payment can be picked:
 * debits = bank debit alerts parsed into amount / ref / date; all = latest messages as they are.
 */
export async function readRecentSms(days = 10) {
  if (!smsSupported) throw new Error('Reading SMS works only in the Android app.');
  if (!(await hasSmsPermission()) && !(await requestSmsPermission())) throw new Error('SMS permission was not given.');
  const msgs = await SmsReader.getMessages(Date.now() - days * 86400000, 500);
  msgs.sort((a, b) => b.date - a.date);
  const debits = [];
  msgs.forEach((m, i) => {
    const t = parseBankSms(m.body, m.address, m.date);
    if (t) debits.push({ ...t, key: `d${i}`, body: m.body, address: m.address, smsDate: m.date });
  });
  return { debits, all: msgs.slice(0, 80).map((m, i) => ({ ...m, key: `m${i}` })) };
}
