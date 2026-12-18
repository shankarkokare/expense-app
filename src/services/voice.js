// Spoken greeting + pending summary in Marathi (text-to-speech only; nothing is recorded).
import * as Speech from 'expo-speech';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fundSummary } from '../utils/funds';

const mutedKey = (uid) => `voiceMuted_${uid}`;
const lastKey = (uid) => `voiceGreetDay_${uid}`;
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const isVoiceMuted = async (uid) => (await AsyncStorage.getItem(mutedKey(uid))) === '1';
export const setVoiceMuted = (uid, muted) => AsyncStorage.setItem(mutedKey(uid), muted ? '1' : '0');
export const alreadyGreetedToday = async (uid) => (await AsyncStorage.getItem(lastKey(uid))) === today();
export const markGreetedToday = (uid) => AsyncStorage.setItem(lastKey(uid), today());

// ---------- Marathi text ----------
export function greetingMr(date = new Date()) {
  const h = date.getHours();
  if (h >= 4 && h < 12) return 'सुप्रभात'; // good morning
  if (h >= 12 && h < 16) return 'शुभ दुपार'; // good afternoon
  if (h >= 16 && h < 21) return 'शुभ संध्याकाळ'; // good evening
  return 'शुभ रात्री'; // good night
}

const rupees = (n) => `${Math.round(Number(n) || 0)} रुपये`;
const sum = (list, f) => list.reduce((t, x) => t + (Number(f ? f(x) : x.amount) || 0), 0);
// "1 खर्च विनंती" / "3 खर्च विनंत्या"
const requests = (n) => `${n} खर्च ${n === 1 ? 'विनंती' : 'विनंत्या'}`;
// "…विनंतीवर / …विनंत्यांवर" (on the request(s))
const onRequests = (n) => `${n} खर्च ${n === 1 ? 'विनंतीवर' : 'विनंत्यांवर'}`;
// singular / plural verb: आहे / आहेत
const are = (n) => (n === 1 ? 'आहे' : 'आहेत');
const paidOrAmount = (e) => (['processed', 'partial'].includes(e.status) && e.paidAmount != null ? e.paidAmount : e.amount);

// What is waiting for this person, as short Marathi sentences
export function pendingLinesMr(profile, { expenses = [], bankTxns = [], settlements = [], fundTxns = [] }) {
  const out = [];
  if (profile.role === 'admin') {
    const pending = expenses.filter((e) => e.status === 'pending');
    if (pending.length) out.push(`मंजुरीसाठी ${requests(pending.length)} प्रलंबित ${are(pending.length)}, एकूण ${rupees(sum(pending))}.`);
    const reply = expenses.filter((e) => e.status === 'info_requested');
    if (reply.length) out.push(`${requests(reply.length)} अधिक माहितीच्या प्रतीक्षेत ${are(reply.length)}.`);
    const bank = bankTxns.filter((t) => t.status === 'pending');
    if (bank.length) out.push(`${bank.length} बँक व्यवहार ${bank.length === 1 ? 'तपासायचा आहे' : 'तपासायचे आहेत'}.`);
    const toSettle = expenses.filter((e) => e.status === 'processed');
    if (toSettle.length) out.push(`पर्यवेक्षकांना ${rupees(sum(toSettle, paidOrAmount))} परत द्यायचे आहेत.`);
  } else if (profile.role === 'supervisor') {
    const mine = expenses.filter((e) => (e.requestedBy === profile.id || e.raisedBy === profile.id) && e.status === 'pending');
    if (mine.length) out.push(`तुमच्या ${requests(mine.length)} मंजुरीसाठी प्रलंबित ${are(mine.length)}, एकूण ${rupees(sum(mine))}.`);
    const info = expenses.filter((e) => (e.requestedBy === profile.id || e.raisedBy === profile.id) && e.status === 'info_requested');
    if (info.length) out.push(`${onRequests(info.length)} ॲडमिनने अधिक माहिती मागितली आहे.`);
    const tasks = expenses.filter((e) => e.supervisorId === profile.id && ['approved', 'processing', 'partial'].includes(e.status));
    if (tasks.length) out.push(`${tasks.length} मंजूर खर्च तुम्हाला ${tasks.length === 1 ? 'भरायचा आहे' : 'भरायचे आहेत'}.`);
    // money the admin still owes: paid from own money, waiting to be settled
    const owed = expenses.filter((e) => e.supervisorId === profile.id && e.status === 'processed');
    if (owed.length) out.push(`ॲडमिनकडून ${rupees(sum(owed, paidOrAmount))} येणे बाकी आहे.`);
    const toConfirm = settlements.filter((s) => s.supervisorId === profile.id && s.status === 'pending');
    if (toConfirm.length) out.push(`ॲडमिनने ${rupees(sum(toConfirm))} पाठवले आहेत, कृपया मिळाल्याची पुष्टी करा.`);
    const f = fundSummary(profile.id, fundTxns, expenses);
    if (f.given > 0) out.push(`तुमच्या आगाऊ रकमेत ${rupees(f.balance)} शिल्लक आहेत.`);
  } else {
    const mine = expenses.filter((e) => e.requestedBy === profile.id && e.status === 'pending');
    if (mine.length) out.push(`तुमच्या ${requests(mine.length)} मंजुरीसाठी प्रलंबित ${are(mine.length)}, एकूण ${rupees(sum(mine))}.`);
    const info = expenses.filter((e) => e.requestedBy === profile.id && e.status === 'info_requested');
    if (info.length) out.push(`${onRequests(info.length)} ॲडमिनने अधिक माहिती मागितली आहे.`);
  }
  return out;
}

export function summaryMr(profile, data) {
  const lines = pendingLinesMr(profile, data);
  return [`${greetingMr()}, ${(profile.name || '').split(' ')[0]}.`, ...(lines.length ? lines : ['आज कोणतेही काम प्रलंबित नाही.'])].join(' ');
}

// Marathi voice if the phone has one; Hindi reads Devanagari as a fallback
let langCache = null;
async function pickLanguage() {
  if (langCache) return langCache;
  try {
    const voices = await Speech.getAvailableVoicesAsync();
    const has = (p) => voices.some((v) => (v.language || '').toLowerCase().replace('_', '-').startsWith(p));
    langCache = has('mr') ? 'mr-IN' : has('hi') ? 'hi-IN' : 'mr-IN';
  } catch (e) {
    langCache = 'mr-IN';
  }
  return langCache;
}

export async function hasMarathiVoice() {
  try {
    const voices = await Speech.getAvailableVoicesAsync();
    return voices.some((v) => (v.language || '').toLowerCase().startsWith('mr'));
  } catch (e) {
    return false;
  }
}

export async function speakMr(text) {
  Speech.stop();
  const language = await pickLanguage();
  Speech.speak(text, { language, rate: 0.95 });
}

export const stopSpeaking = () => Speech.stop();
