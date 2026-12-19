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
// Each listening window has its own session; events that arrive before this session's own
// "start" (e.g. the "aborted"/"end" of the previous one) are ignored, so it never stops by itself.
let active = null;
let sessionNo = 0;

export const recognitionEvents = {
  start() {
    if (active) active.started = true;
  },
  result(e) {
    if (!active || !active.started) return;
    const alts = (e.results || []).map((r) => r.transcript).filter((t) => t && t.trim());
    if (alts.length) active.alts = alts;
    if (e.isFinal && active.alts.length) active.finish();
  },
  error(e) {
    if (!active) return;
    if (e && e.error === 'not-allowed') {
      active.denied = true;
      return active.finish();
    }
    // "no-speech" / "nomatch" (or left over from the previous session): "end" always follows,
    // and that decides whether to listen again
  },
  end() {
    if (!active || !active.started) return;
    active.started = false;
    if (active.alts.length) return active.finish();
    active.restart();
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

const startRecognizer = (lang) =>
  ExpoSpeechRecognitionModule.start({ lang: lang === 'mr' ? 'mr-IN' : 'en-IN', interimResults: true, continuous: false, maxAlternatives: 3 });

// Listens for up to windowMs (10 s). Resolves { alts: [transcripts…], denied }; alts is empty when nobody spoke.
export function listenOnce(lang, windowMs = 10000) {
  if (active) active.finish();
  const id = ++sessionNo;
  return new Promise((resolve) => {
    const deadline = Date.now() + windowMs;
    const s = { id, alts: [], denied: false, started: false, timers: [] };
    s.finish = () => {
      if (active !== s) return;
      active = null;
      s.timers.forEach(clearTimeout);
      try {
        ExpoSpeechRecognitionModule.abort();
      } catch (e) {
        // already stopped
      }
      resolve({ alts: s.alts, denied: s.denied });
    };
    // the recogniser gave up early (silence): start it again while time is left
    s.restart = () => {
      if (active !== s) return;
      if (Date.now() > deadline - 1200) return s.finish();
      s.timers.push(
        setTimeout(() => {
          if (active !== s) return;
          try {
            startRecognizer(lang);
          } catch (e) {
            s.finish();
          }
        }, 250)
      );
    };
    active = s;
    // end of the window: ask for a final result, then give up
    s.timers.push(
      setTimeout(() => {
        if (active !== s) return;
        try {
          ExpoSpeechRecognitionModule.stop();
        } catch (e) {
          // ignore
        }
        s.timers.push(setTimeout(() => s.finish(), 1500));
      }, windowMs)
    );
    try {
      startRecognizer(lang);
    } catch (e) {
      s.finish();
    }
  });
}

export function stopListening() {
  if (active) active.finish();
}

// ---------- first opening of the day (voice plays by itself; later openings ask first) ----------
const dayKey = (uid) => `voiceDay_${uid}`;
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};
export const isFirstOpenToday = async (uid) => (await AsyncStorage.getItem(dayKey(uid))) !== todayStr();
export const markOpenedToday = (uid) => AsyncStorage.setItem(dayKey(uid), todayStr());

// ---------- greeting + pending summary ----------
export function greeting(lang, date = new Date()) {
  const h = date.getHours();
  if (lang === 'mr') return h >= 4 && h < 12 ? 'सुप्रभात' : h >= 12 && h < 16 ? 'शुभ दुपार' : h >= 16 && h < 21 ? 'शुभ संध्याकाळ' : 'शुभ रात्री';
  return h >= 4 && h < 12 ? 'Good morning' : h >= 12 && h < 17 ? 'Good afternoon' : 'Good evening';
}

const sumOf = (list, f) => list.reduce((t, x) => t + (Number(f ? f(x) : x.amount) || 0), 0);
const paidOrAmount = (e) => (['review', 'processed', 'partial'].includes(e.status) && e.paidAmount != null ? e.paidAmount : e.amount);
export const rupeesText = (n, lang) => `${Math.round(Number(n) || 0)} ${lang === 'mr' ? 'रुपये' : 'rupees'}`;

const MR = {
  are: (n) => (n === 1 ? 'आहे' : 'आहेत'),
  req: (n) => `${n} खर्च ${n === 1 ? 'विनंती' : 'विनंत्या'}`,
  onReq: (n) => `${n} खर्च ${n === 1 ? 'विनंतीवर' : 'विनंत्यांवर'}`,
};
const EN = { req: (n) => `${n} expense request${n === 1 ? '' : 's'}`, is: (n) => (n === 1 ? 'is' : 'are') };

// Short sentences: what is waiting for this person
export function pendingLines(profile, { expenses = [], bankTxns = [], settlements = [], fundTxns = [], reminders = [] }, lang = 'en') {
  const mr = lang === 'mr';
  const r = (n) => rupeesText(n, lang);
  const out = [];
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const due = reminders.filter((x) => x.forUid === profile.id && x.status !== 'done' && x.date <= today);
  if (due.length)
    out.push(mr ? `आज ${due.length} ${due.length === 1 ? 'आठवण' : 'आठवणी'}: ${due.slice(0, 3).map((x) => x.title).join(', ')}.` : `${due.length} reminder${due.length === 1 ? '' : 's'} due: ${due.slice(0, 3).map((x) => x.title).join(', ')}.`);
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

// ---------- is the assistant on screen? (other pop-ups wait until it closes) ----------
let assistantVisible = false;
const visListeners = new Set();
export const setAssistantVisible = (v) => {
  assistantVisible = v;
  visListeners.forEach((fn) => fn(v));
};
export const isAssistantVisible = () => assistantVisible;
export const onAssistantVisible = (fn) => {
  visListeners.add(fn);
  return () => visListeners.delete(fn);
};
