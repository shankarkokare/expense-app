import React, { useEffect, useRef, useState } from 'react';
import { Modal, View, Text, TextInput, TouchableOpacity, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { useExpenses, useBankTxns, useSettlements, useFundTxns, useUsers, useVendors, useReminders } from '../hooks';
import { useTypeLists } from './ExpenseTypeFields';
import * as api from '../services/db';
import {
  say,
  stopSpeaking,
  listenOnce,
  stopListening,
  micPermission,
  recognitionEvents,
  isVoiceMuted,
  getVoiceLang,
  onOpenAssistant,
  openAssistant,
  isFirstOpenToday,
  markOpenedToday,
  setAssistantVisible,
} from '../services/voice';
import { runAssistant, CANCEL } from '../voice/assistantFlow';
import { phrases } from '../voice/phrases';
import { isStop } from '../voice/parse';
import { navigateTo } from '../navigation/navRef';
import { colors } from '../theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const SILENT_REPEATS = 3; // no answer in 10 s → ask again, up to 3 times, then wait for a tap

// Voice assistant
//  • first opening of the day: starts by itself (greeting + pending work, then questions)
//  • later openings: asks first: with voice, without voice (tap the answers), or not now
//  • mute at any time: the questions stay on screen and are answered by tapping / typing
export default function VoiceAssistant({ profile }) {
  const expenses = useExpenses(profile);
  const bankTxns = useBankTxns(profile);
  const settlements = useSettlements(profile);
  const fundTxns = useFundTxns(profile);
  const users = useUsers(profile.role === 'admin');
  const vendors = useVendors();
  const reminders = useReminders(profile);
  const lists = useTypeLists();
  const insets = useSafeAreaInsets();

  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState(false); // later openings: "listen to the voice assistant?"
  const [q, setQ] = useState(null); // { text, options, input }
  const [mode, setMode] = useState('idle'); // speaking | listening | waiting
  const [heard, setHeard] = useState('');
  const [typed, setTyped] = useState('');
  const [lang, setLang] = useState('en');
  const [micOff, setMicOff] = useState(false);
  const [muted, setMuted] = useState(false);

  const running = useRef(false);
  const cancelled = useRef(false);
  const mutedRef = useRef(false);
  const tap = useRef(null);
  const lastSaid = useRef(''); // shown above the next question (e.g. the expense being reviewed)
  const autoStarted = useRef(false);
  const data = useRef({});
  const listsRef = useRef(lists);
  data.current = { expenses: expenses || [], bankTxns: bankTxns || [], settlements: settlements || [], fundTxns: fundTxns || [], users: users || [], vendors: vendors || [], reminders: reminders || [] };
  listsRef.current = lists;
  const ready = !!(expenses && bankTxns && settlements && fundTxns && vendors && (profile.role !== 'admin' || users));

  // recognition events → services/voice
  useSpeechRecognitionEvent('start', () => recognitionEvents.start());
  useSpeechRecognitionEvent('result', (e) => {
    const t = e.results && e.results[0] ? e.results[0].transcript : '';
    if (t) setHeard(t);
    recognitionEvents.result(e);
  });
  useSpeechRecognitionEvent('error', (e) => recognitionEvents.error(e));
  useSpeechRecognitionEvent('end', () => recognitionEvents.end());

  const answer = (v) => {
    const r = tap.current;
    tap.current = null;
    if (r) r(v);
  };
  const waitTap = () => new Promise((res) => (tap.current = res));

  const setMute = (m) => {
    mutedRef.current = m;
    setMuted(m);
    if (m) {
      answer({ muted: true }); // stop the current question's speaking / listening and keep it on screen
      stopSpeaking();
      stopListening();
    } else answer({ retry: true });
  };

  const close = () => {
    cancelled.current = true;
    stopSpeaking();
    stopListening();
    answer({ cancel: true });
    setOpen(false);
    setPrompt(false);
    setQ(null);
    setMode('idle');
  };

  const start = async ({ greet, silent = false }) => {
    setPrompt(false);
    if (running.current) return setOpen(true);
    running.current = true;
    cancelled.current = false;
    lastSaid.current = '';
    mutedRef.current = silent;
    setMuted(silent);
    const l = await getVoiceLang(profile.id);
    setLang(l);
    const T = phrases(l);
    setOpen(true);
    setHeard('');
    const mic = silent ? true : await micPermission();
    setMicOff(!mic);
    const check = () => {
      if (cancelled.current) throw CANCEL;
    };
    const speak = async (text) => {
      if (mutedRef.current) return;
      await say(text, l);
    };

    const io = {
      say: async (text) => {
        check();
        setQ({ text, options: [], input: null });
        lastSaid.current = text;
        if (mutedRef.current) return; // muted: messages just show
        setMode('speaking');
        await speak(text);
        check();
      },
      ask: async (spec) => {
        let failed = 0; // not understood
        let silentTimes = 0; // nobody spoke
        let speakIt = true;
        let text = spec.text;
        for (;;) {
          check();
          const waitOnly = mutedRef.current || !mic || failed >= 3 || silentTimes >= SILENT_REPEATS;
          setQ({ note: lastSaid.current, text: waitOnly && !mutedRef.current ? `${spec.text}\n\n${T.tapHint}` : spec.text, options: spec.options || [], input: spec.input || null });
          setTyped('');
          const tapP = waitTap(); // a tap can answer at any moment, even while it is still speaking
          let r = null;
          if (speakIt && !waitOnly) {
            setMode('speaking');
            r = await Promise.race([speak(text).then(() => null), tapP]);
            if (r) stopSpeaking();
            check();
          }
          speakIt = true;
          if (!r && !waitOnly) {
            setHeard('');
            setMode('listening');
            r = await Promise.race([listenOnce(l, 10000).then((v) => ({ voice: v })), tapP]);
          } else if (!r) {
            setMode('waiting');
            r = await tapP;
          }
          check();
          if (r.cancel) throw CANCEL;
          if (r.muted) continue; // shown again, silently
          if (r.retry) {
            failed = 0;
            silentTimes = 0;
            speakIt = false; // mic button: just listen again
            continue;
          }
          if (r.option != null) {
            stopListening();
            lastSaid.current = '';
            return r.option;
          }
          if (r.typed != null) {
            stopListening();
            const v = spec.parse([r.typed]);
            if (v !== undefined) {
              lastSaid.current = '';
              return v;
            }
            failed += 1;
            text = T.sorry + spec.text;
            continue;
          }
          if (r.voice) {
            if (r.voice.denied) setMicOff(true);
            const alts = r.voice.alts || [];
            if (!alts.length) {
              // nobody spoke for 10 seconds: ask the same question again
              silentTimes += 1;
              text = spec.text;
              continue;
            }
            setHeard(alts[0]);
            if (isStop(alts)) throw CANCEL;
            const v = spec.parse(alts);
            if (v !== undefined) {
              lastSaid.current = '';
              return v;
            }
            failed += 1;
            text = T.sorry + spec.text;
          }
        }
      },
    };

    try {
      if (!mic) await io.say(T.noMic);
      await runAssistant({
        lang: l,
        profile,
        io,
        greet,
        api,
        openExpense: (id) => {
          cancelled.current = true;
          setOpen(false);
          setTimeout(() => navigateTo('ExpenseDetail', { id }), 300);
        },
        get lists() {
          return listsRef.current;
        },
        get data() {
          return data.current;
        },
      });
    } catch (err) {
      if (err !== CANCEL) console.warn('Voice assistant stopped', err);
    } finally {
      running.current = false;
      stopListening();
      if (!cancelled.current) setTimeout(() => !running.current && setOpen(false), 800);
      setMode('idle');
    }
  };

  // When the app opens: first time today → start; later → ask whether to use it
  useEffect(() => {
    if (!ready || autoStarted.current) return;
    autoStarted.current = true;
    (async () => {
      if (await isVoiceMuted(profile.id)) return;
      setLang(await getVoiceLang(profile.id));
      const first = await isFirstOpenToday(profile.id);
      await markOpenedToday(profile.id);
      if (first) setTimeout(() => start({ greet: true }), 900);
      else {
        setPrompt(true);
        setOpen(true);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // Header mic / My Profile → ask how to use it
  useEffect(
    () =>
      onOpenAssistant(async () => {
        if (!ready) return;
        setLang(await getVoiceLang(profile.id));
        if (running.current) return setOpen(true);
        setPrompt(true);
        setOpen(true);
      }),
    [ready] // eslint-disable-line react-hooks/exhaustive-deps
  );

  useEffect(() => setAssistantVisible(open), [open]);

  // stop talking when logging out
  useEffect(
    () => () => {
      cancelled.current = true;
      stopSpeaking();
      stopListening();
    },
    []
  );

  const mr = lang === 'mr';
  const status = muted
    ? mr
      ? 'आवाज बंद · उत्तर टॅप करा किंवा टाइप करा'
      : 'Voice off · tap or type your answer'
    : mode === 'listening'
    ? mr
      ? 'ऐकत आहे… बोला (10 सेकंद)'
      : 'Listening… speak now (10 seconds)'
    : mode === 'speaking'
    ? mr
      ? 'बोलत आहे…'
      : 'Speaking…'
    : mode === 'waiting'
    ? mr
      ? 'टॅप करा किंवा टाइप करा'
      : 'Tap or type your answer'
    : '';

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={close}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(10,30,22,0.35)' }}>
        <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingBottom: 18 + insets.bottom, maxHeight: '85%', overflow: 'hidden' }}>
          {/* header band */}
          <View style={{ backgroundColor: colors.primary, paddingHorizontal: 18, paddingTop: 16, paddingBottom: 18 }}>
            <View style={{ position: 'absolute', right: -30, top: -40, width: 130, height: 130, borderRadius: 65, backgroundColor: 'rgba(255,255,255,0.08)' }} />
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: mode === 'listening' && !muted ? '#FF5252' : 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
                <Ionicons name={muted ? 'volume-mute' : mode === 'listening' ? 'mic' : 'chatbubble-ellipses'} size={20} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', fontSize: 17, color: '#fff' }}>{mr ? 'व्हॉइस असिस्टंट' : 'Voice assistant'}</Text>
                {!prompt && status ? <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 12, marginTop: 2 }}>{status}</Text> : null}
              </View>
              {!prompt ? (
                <TouchableOpacity onPress={() => setMute(!muted)} hitSlop={10} style={{ marginRight: 16 }}>
                  <Ionicons name={muted ? 'volume-high' : 'volume-mute'} size={24} color="#fff" />
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity onPress={close} hitSlop={12}>
                <Ionicons name="close" size={26} color="#fff" />
              </TouchableOpacity>
            </View>
          </View>

          {prompt ? (
            <View style={{ padding: 18 }}>
              <Text style={{ fontSize: 18, color: colors.text, lineHeight: 26, marginBottom: 16 }}>
                {mr ? 'व्हॉइस असिस्टंट ऐकायचा आहे का?' : 'Do you want to listen to the voice assistant?'}
              </Text>
              {[
                { icon: 'volume-high', label: mr ? 'होय, आवाजासह' : 'Yes, with voice', onPress: () => start({ greet: true }), primary: true },
                { icon: 'hand-left-outline', label: mr ? 'आवाजाशिवाय (टॅप करून भरा)' : 'Without voice (tap to fill)', onPress: () => start({ greet: false, silent: true }) },
                { icon: 'close-circle-outline', label: mr ? 'आत्ता नको' : 'Not now', onPress: close },
              ].map((b) => (
                <TouchableOpacity
                  key={b.label}
                  onPress={b.onPress}
                  style={{ flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 14, marginBottom: 10, backgroundColor: b.primary ? colors.primary : colors.primaryLight }}
                >
                  <Ionicons name={b.icon} size={20} color={b.primary ? '#fff' : colors.primaryDark} style={{ marginRight: 10 }} />
                  <Text style={{ color: b.primary ? '#fff' : colors.primaryDark, fontWeight: '700', fontSize: 16 }}>{b.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : (
            <>
              <ScrollView style={{ flexGrow: 0, paddingHorizontal: 18, paddingTop: 16 }} keyboardShouldPersistTaps="handled">
                {q && q.note ? (
                  <View style={{ backgroundColor: colors.bg, borderRadius: 12, padding: 12, marginBottom: 12, borderLeftWidth: 3, borderLeftColor: colors.primary }}>
                    <Text style={{ color: colors.text, fontSize: 14, lineHeight: 20 }}>{q.note}</Text>
                  </View>
                ) : null}
                <Text style={{ fontSize: 19, color: colors.text, lineHeight: 27, fontWeight: '600' }}>{q ? q.text : ''}</Text>
                {heard && !muted ? (
                  <View style={{ backgroundColor: colors.primaryLight, borderRadius: 12, padding: 10, marginTop: 12, alignSelf: 'flex-start' }}>
                    <Text style={{ color: colors.primaryDark }}>{(mr ? 'ऐकले: ' : 'Heard: ') + heard}</Text>
                  </View>
                ) : null}
                {micOff && !muted ? <Text style={{ color: colors.warning, marginTop: 8, fontSize: 12 }}>{phrases(lang).noMic}</Text> : null}

                {q && q.options && q.options.length ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 14 }}>
                    {q.options.map((o) => (
                      <TouchableOpacity
                        key={String(o.key)}
                        onPress={() => answer({ option: o.key })}
                        style={{ backgroundColor: '#fff', borderWidth: 1.5, borderColor: colors.primary, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 9, marginRight: 8, marginBottom: 8 }}
                      >
                        <Text style={{ color: colors.primary, fontWeight: '700' }}>{o.label}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                ) : null}

                {q && q.input ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 12 }}>
                    <TextInput
                      value={typed}
                      onChangeText={setTyped}
                      placeholder={q.input === 'number' ? (mr ? 'रक्कम' : 'Amount') : mr ? 'उत्तर टाइप करा' : 'Type your answer'}
                      keyboardType={q.input === 'number' ? 'decimal-pad' : 'default'}
                      onSubmitEditing={() => typed.trim() && answer({ typed: typed.trim() })}
                      placeholderTextColor="#9AA39E"
                      style={{ flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, fontSize: 16, color: colors.text, marginRight: 8, backgroundColor: '#FAFBFA' }}
                    />
                    <TouchableOpacity onPress={() => typed.trim() && answer({ typed: typed.trim() })} style={{ backgroundColor: colors.primary, borderRadius: 12, padding: 12 }}>
                      <Ionicons name="send" size={20} color="#fff" />
                    </TouchableOpacity>
                  </View>
                ) : null}
              </ScrollView>

              <View style={{ flexDirection: 'row', marginTop: 16, paddingHorizontal: 18 }}>
                {q && (q.options?.length || q.input) && !micOff && !muted ? (
                  <TouchableOpacity
                    onPress={() => {
                      answer({ retry: true }); // first, so it wins over the stopped listening
                      stopSpeaking();
                      stopListening();
                    }}
                    style={{ flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', backgroundColor: colors.primaryLight, borderRadius: 14, padding: 13, marginRight: 8 }}
                  >
                    <Ionicons name="mic" size={20} color={colors.primaryDark} style={{ marginRight: 6 }} />
                    <Text style={{ color: colors.primaryDark, fontWeight: '700' }}>{mr ? 'पुन्हा बोला' : 'Speak again'}</Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity onPress={close} style={{ flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 13 }}>
                  <Ionicons name="stop-circle-outline" size={20} color={colors.text} style={{ marginRight: 6 }} />
                  <Text style={{ color: colors.text, fontWeight: '700' }}>{mr ? 'थांबा' : 'Stop'}</Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

// small mic for the screen headers
export function VoiceHeaderButton() {
  return (
    <TouchableOpacity onPress={openAssistant} style={{ marginRight: 14 }} hitSlop={8}>
      <Ionicons name="mic-outline" size={25} color={colors.primary} />
    </TouchableOpacity>
  );
}
