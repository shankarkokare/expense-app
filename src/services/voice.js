// Voice: speaking (expo-speech) and listening (expo-speech-recognition), English or Marathi.
import * as Speech from 'expo-speech';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';
import { fundSummary } from '../utils/funds';

// ---------- settings (per user, on this phone) ----------
const mutedKey = (uid) => `voiceMuted_${uid}`;
const langKey = (uid) => `voiceLang_${uid}`;
export const isVoiceMuted = async (uid) => (await AsyncStorage.getItem(mutedKey(uid))) === '1';
export const setVoiceMuted = (uid, muted) => AsyncStorage.setItem(mutedKey(uid), muted ? '1' : '0');
export const getVoiceLang = async (uid) => ((await AsyncStorage.getItem(langKey(uid))) === 'mr' ? 'mr' : 'en'); // English by default
export const setVoiceLang = (uid, lang) => AsyncStorage.setItem(langKey(uid), lang === 'mr' ? 'mr' : 'en');

// ---------- open the assistant from anywhere (header mic, My Profile) ----------
const openers = new Set();
export const onOpenAssistant = (fn) => {
  openers.add(fn);
  return () => openers.delete(fn);
};
export const openAssistant = () => openers.forEach((fn) => fn());

// ---------- speaking ----------
let mrTtsLang = null;
async function ttsLang(lang) {
  if (lang !== 'mr') return 'en-IN';
  if (mrTtsLang) return mrTtsLang;
  try {
    const voices = await Speech.getAvailableVoicesAsync();
    const has = (p) => voices.some((v) => (v.language || '').toLowerCase().replace('_', '-').startsWith(p));
    mrTtsLang = has('mr') ? 'mr-IN' : has('hi') ? 'hi-IN' : 'mr-IN'; // Hindi reads Devanagari if no Marathi voice
  } catch (e) {
    mrTtsLang = 'mr-IN';
  }
  return mrTtsLang;
}

export async function hasMarathiVoice() {
  try {
    const voices = await Speech.getAvailableVoicesAsync();
    return voices.some((v) => (v.language || '').toLowerCase().startsWith('mr'));
  } catch (e) {
    return false;
  }
}

// Resolves when finished (or stopped)
export async function say(text, lang) {
  const language = await ttsLang(lang);
  return new Promise((resolve) => {
    Speech.stop();
    const done = () => resolve();
    Speech.speak(String(text).slice(0, 3900), { language, rate: lang === 'mr' ? 0.95 : 1, onDone: done, onStopped: done, onError: done });
  });
}
export const stopSpeaking = () => Speech.stop();

// ---------- listening ----------
// The VoiceAssistant component forwards recognition events here (useSpeechRecognitionEvent).
let pending = null;
export const recognitionEvents = {
  result(e) {
    if (!pending) return;
    const alts = (e.results || []).map((r) => r.transcript).filter(Boolean);
    if (alts.length) pending.alts = alts;
    if (e.isFinal) pending.finish();
  },
  error(e) {
    if (!pending) return;
    if (e && e.error === 'not-allowed') pending.denied = true;
    pending.finish();
  },
  end() {
    if (pending) pending.finish();
  },
};

export async function micPermission() {
  try {
    const r = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    return !!r.granted;
  } catch (e) {
    return false;
  }
}

// One answer: { alts: [transcripts…], denied }
export function listenOnce(lang, timeoutMs = 9000) {
  stopListening();
  return new Promise((resolve) => {
    const p = { alts: [], denied: false };
    let t = null;
    p.finish = () => {
      if (pending !== p) return;
      pending = null;
      clearTimeout(t);
      resolve({ alts: p.alts, denied: p.denied });
    };
    pending = p;
    t = setTimeout(() => {
      try {
        ExpoSpeechRecognitionModule.stop();
      } catch (e) {
        // ignore
      }
      setTimeout(() => p.finish(), 1500);
    }, timeoutMs);
    try {
      ExpoSpeechRecognitionModule.start({ lang: lang === 'mr' ? 'mr-IN' : 'en-IN', interimResults: true, continuous: false, maxAlternatives: 3 });
    } catch (e) {
      p.finish();
    }
  });
}

export function stopListening() {
  if (pending) pending.finish();
  try {
    ExpoSpeechRecognitionModule.abort();
  } catch (e) {
    // not listening
  }
}

// ---------- greeting + pending summary ----------
export function greeting(lang, date = new Date()) {
  const h = date.getHours();
  if (lang === 'mr') return h >= 4 && h < 12 ? 'सुप्रभात' : h >= 12 && h < 16 ? 'शुभ दुपार' : h >= 16 && h < 21 ? 'शुभ संध्याकाळ' : 'शुभ रात्री';
  return h >= 4 && h < 12 ? 'Good morning' : h >= 12 && h < 17 ? 'Good afternoon' : 'Good evening';
}

const sumOf = (list, f) => list.reduce((t, x) => t + (Number(f ? f(x) : x.amount) || 0), 0);
const paidOrAmount = (e) => (['processed', 'partial'].includes(e.status) && e.paidAmount != null ? e.paidAmount : e.amount);
export const rupeesText = (n, lang) => `${Math.round(Number(n) || 0)} ${lang === 'mr' ? 'रुपये' : 'rupees'}`;

const MR = {
  are: (n) => (n === 1 ? 'आहे' : 'आहेत'),
  req: (n) => `${n} खर्च ${n === 1 ? 'विनंती' : 'विनंत्या'}`,
  onReq: (n) => `${n} खर्च ${n === 1 ? 'विनंतीवर' : 'विनंत्यांवर'}`,
};
const EN = { req: (n) => `${n} expense request${n === 1 ? '' : 's'}`, is: (n) => (n === 1 ? 'is' : 'are') };

// Short sentences: what is waiting for this person
export function pendingLines(profile, { expenses = [], bankTxns = [], settlements = [], fundTxns = [] }, lang = 'en') {
  const mr = lang === 'mr';
  const r = (n) => rupeesText(n, lang);
  const out = [];
  const mineOf = (e) => e.requestedBy === profile.id || e.raisedBy === profile.id;
  if (profile.role === 'admin') {
    const pend = expenses.filter((e) => e.status === 'pending');
    if (pend.length)
      out.push(mr ? `मंजुरीसाठी ${MR.req(pend.length)} प्रलंबित ${MR.are(pend.length)}, एकूण ${r(sumOf(pend))}.` : `${EN.req(pend.length)} ${EN.is(pend.length)} waiting for your approval, ${r(sumOf(pend))} in total.`);
    const info = expenses.filter((e) => e.status === 'info_requested');
    if (info.length) out.push(mr ? `${MR.req(info.length)} अधिक माहितीच्या प्रतीक्षेत ${MR.are(info.length)}.` : `${EN.req(info.length)} ${EN.is(info.length)} waiting for more information.`);
    const bank = bankTxns.filter((t) => t.status === 'pending');
    if (bank.length) out.push(mr ? `${bank.length} बँक व्यवहार ${bank.length === 1 ? 'तपासायचा आहे' : 'तपासायचे आहेत'}.` : `${bank.length} bank transaction${bank.length === 1 ? '' : 's'} to review.`);
    const toSettle = expenses.filter((e) => e.status === 'processed');
    if (toSettle.length) out.push(mr ? `पर्यवेक्षकांना ${r(sumOf(toSettle, paidOrAmount))} परत द्यायचे आहेत.` : `${r(sumOf(toSettle, paidOrAmount))} to be settled with supervisors.`);
  } else {
    const mine = expenses.filter((e) => mineOf(e) && e.status === 'pending');
    if (mine.length)
      out.push(mr ? `तुमच्या ${MR.req(mine.length)} मंजुरीसाठी प्रलंबित ${MR.are(mine.length)}, एकूण ${r(sumOf(mine))}.` : `${EN.req(mine.length)} of yours ${EN.is(mine.length)} waiting for approval, ${r(sumOf(mine))} in total.`);
    const info = expenses.filter((e) => mineOf(e) && e.status === 'info_requested');
    if (info.length) out.push(mr ? `${MR.onReq(info.length)} ॲडमिनने अधिक माहिती मागितली आहे.` : `The admin asked for more information on ${EN.req(info.length)}.`);
    if (profile.role === 'supervisor') {
      const tasks = expenses.filter((e) => e.supervisorId === profile.id && ['approved', 'processing', 'partial'].includes(e.status));
      if (tasks.length) out.push(mr ? `${tasks.length} मंजूर खर्च तुम्हाला ${tasks.length === 1 ? 'भरायचा आहे' : 'भरायचे आहेत'}.` : `${tasks.length} approved expense${tasks.length === 1 ? '' : 's'} for you to pay.`);
      const owed = expenses.filter((e) => e.supervisorId === profile.id && e.status === 'processed');
      if (owed.length) out.push(mr ? `ॲडमिनकडून ${r(sumOf(owed, paidOrAmount))} येणे बाकी आहे.` : `${r(sumOf(owed, paidOrAmount))} is still to be received from the admin.`);
      const toConfirm = settlements.filter((s) => s.supervisorId === profile.id && s.status === 'pending');
      if (toConfirm.length) out.push(mr ? `ॲडमिनने ${r(sumOf(toConfirm))} पाठवले आहेत, कृपया मिळाल्याची पुष्टी करा.` : `The admin sent ${r(sumOf(toConfirm))}. Please confirm you received it.`);
      const f = fundSummary(profile.id, fundTxns, expenses);
      if (f.given > 0) out.push(mr ? `तुमच्या आगाऊ रकमेत ${r(f.balance)} शिल्लक आहेत.` : `Your advance balance is ${r(f.balance)}.`);
    }
  }
  return out;
}

export function summaryText(profile, data, lang = 'en') {
  const lines = pendingLines(profile, data, lang);
  const first = (profile.name || '').split(' ')[0];
  const none = lang === 'mr' ? 'आज कोणतेही काम प्रलंबित नाही.' : 'Nothing is pending today.';
  return [`${greeting(lang)}, ${first}.`, ...(lines.length ? lines : [none])].join(' ');
}
