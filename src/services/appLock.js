import * as SecureStore from 'expo-secure-store';
import * as LocalAuthentication from 'expo-local-authentication';

// App lock (per person, on this phone only): a 4-digit MPIN and/or fingerprint / Face ID.
// The MPIN is kept hashed in the phone's secure storage; it never leaves the phone.
const key = (uid, k) => `lock_${k}_${uid}`.replace(/[^\w.-]/g, '_');

function hash(uid, pin) {
  // small, salted string hash (the value is also protected by the phone's secure storage)
  let h1 = 0x811c9dc5;
  let h2 = 0x1b873593;
  const s = `${uid}:${pin}:expense-manager`;
  for (let r = 0; r < 500; r++) {
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i) + r;
      h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
      h2 = Math.imul(h2 ^ c, 2246822519) >>> 0;
    }
  }
  return h1.toString(16) + h2.toString(16);
}

export async function lockSettings(uid) {
  try {
    const [mpin, bio] = await Promise.all([SecureStore.getItemAsync(key(uid, 'mpin')), SecureStore.getItemAsync(key(uid, 'bio'))]);
    return { hasMpin: !!mpin, biometric: bio === '1' };
  } catch {
    return { hasMpin: false, biometric: false };
  }
}

export const lockEnabled = async (uid) => {
  const s = await lockSettings(uid);
  return s.hasMpin || s.biometric;
};

export const setMpin = (uid, pin) => SecureStore.setItemAsync(key(uid, 'mpin'), hash(uid, pin));
export const clearMpin = (uid) => SecureStore.deleteItemAsync(key(uid, 'mpin'));
export async function checkMpin(uid, pin) {
  const saved = await SecureStore.getItemAsync(key(uid, 'mpin'));
  return !!saved && saved === hash(uid, pin);
}

export const setBiometric = (uid, on) => (on ? SecureStore.setItemAsync(key(uid, 'bio'), '1') : SecureStore.deleteItemAsync(key(uid, 'bio')));

// What this phone offers: 'face', 'fingerprint', or null (none / nothing enrolled)
export async function biometricKind() {
  try {
    if (!(await LocalAuthentication.hasHardwareAsync()) || !(await LocalAuthentication.isEnrolledAsync())) return null;
    const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
    if (types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) return 'face';
    return 'fingerprint';
  } catch {
    return null;
  }
}

export async function askBiometric(reason = 'Unlock My Family Manager') {
  try {
    const r = await LocalAuthentication.authenticateAsync({ promptMessage: reason, cancelLabel: 'Use MPIN', disableDeviceFallback: true });
    return !!r.success;
  } catch {
    return false;
  }
}
