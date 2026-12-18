import React, { useEffect, useRef, useState } from 'react';
import { Modal, View, Text, TextInput, TouchableOpacity, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { useExpenses, useBankTxns, useSettlements, useFundTxns, useUsers, useVendors } from '../hooks';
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
} from '../services/voice';
import { runAssistant, CANCEL } from '../voice/assistantFlow';
import { phrases } from '../voice/phrases';
import { isStop } from '../voice/parse';
import { colors } from '../theme';

// Voice assistant: opens by itself once when the user logs in / opens the app (greeting + pending work),
// then asks to raise expenses and, for the admin, to review approvals. Also opened from the header mic.
export default function VoiceAssistant({ profile }) {
  const expenses = useExpenses(profile);
  const bankTxns = useBankTxns(profile);
  const settlements = useSettlements(profile);
  const fundTxns = useFundTxns(profile);
  const users = useUsers(profile.role === 'admin');
  const vendors = useVendors();
  const lists = useTypeLists();

  const [open, setOpen] = useState(false);
  const [q, setQ] = useState(null); // { text, options, input }
  const [mode, setMode] = useState('idle'); // speaking | listening | waiting
  const [heard, setHeard] = useState('');
  const [typed, setTyped] = useState('');
  const [lang, setLang] = useState('en');
  const [micOff, setMicOff] = useState(false);

  const running = useRef(false);
  const cancelled = useRef(false);
  const tap = useRef(null);
  const autoStarted = useRef(false);
  const data = useRef({});
  const listsRef = useRef(lists);
  data.current = { expenses: expenses || [], bankTxns: bankTxns || [], settlements: settlements || [], fundTxns: fundTxns || [], users: users || [], vendors: vendors || [] };
  listsRef.current = lists;
  const ready = !!(expenses && bankTxns && settlements && fundTxns && vendors && (profile.role !== 'admin' || users));

  // recognition events → services/voice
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

  const close = () => {
    cancelled.current = true;
    stopSpeaking();
    stopListening();
    answer({ cancel: true });
    setOpen(false);
    setQ(null);
    setMode('idle');
  };

  const start = async ({ greet }) => {
    if (running.current) return setOpen(true);
    running.current = true;
    cancelled.current = false;
    const l = await getVoiceLang(profile.id);
    setLang(l);
    const T = phrases(l);
    setOpen(true);
    setHeard('');
    const mic = await micPermission();
    setMicOff(!mic);
    const check = () => {
      if (cancelled.current) throw CANCEL;
    };

    const io = {
      say: async (text) => {
        check();
        setQ({ text, options: [], input: null });
        setMode('speaking');
        await say(text, l);
        check();
      },
      ask: async (spec) => {
        let attempts = 0;
        let speak = true;
        let text = spec.text;
        for (;;) {
          check();
          setQ({ text: attempts >= 3 ? `${spec.text}\n\n${T.tapHint}` : spec.text, options: spec.options || [], input: spec.input || null });
          setTyped('');
          const tapP = waitTap(); // a tap can answer at any moment, even while it is still speaking
          let r = null;
          if (speak) {
            setMode('speaking');
            r = await Promise.race([say(text, l).then(() => null), tapP]);
            if (r) stopSpeaking();
            check();
          }
          speak = true;
          if (!r && mic && attempts < 3) {
            setHeard('');
            setMode('listening');
            r = await Promise.race([listenOnce(l).then((v) => ({ voice: v })), tapP]);
          } else if (!r) {
            setMode('waiting');
            r = await tapP;
          }
          check();
          if (r.cancel) throw CANCEL;
          if (r.retry) {
            attempts = 0;
            speak = false;
            continue;
          }
          if (r.option != null) {
            stopListening();
            return r.option;
          }
          if (r.typed != null) {
            stopListening();
            const v = spec.parse([r.typed]);
            if (v !== undefined) return v;
          }
          if (r.voice) {
            const alts = r.voice.alts || [];
            if (alts[0]) setHeard(alts[0]);
            if (isStop(alts)) throw CANCEL;
            const v = alts.length ? spec.parse(alts) : undefined;
            if (v !== undefined) return v;
          }
          attempts += 1;
          text = T.sorry + spec.text;
          if (attempts >= 3) speak = false; // stop asking aloud: wait for a tap, typing or the mic button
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
      if (!cancelled.current) setTimeout(() => !running.current && setOpen(false), 600);
      setMode('idle');
    }
  };

  // Once per login / app opening, unless turned off in My Profile
  useEffect(() => {
    if (!ready || autoStarted.current) return;
    autoStarted.current = true;
    isVoiceMuted(profile.id).then((m) => !m && setTimeout(() => start({ greet: true }), 900));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // Header mic / My Profile → start again (no greeting)
  useEffect(() => onOpenAssistant(() => ready && start({ greet: false })), [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // stop talking when logging out
  useEffect(() => () => {
    cancelled.current = true;
    stopSpeaking();
    stopListening();
  }, []);

  const mr = lang === 'mr';
  const status =
    mode === 'listening' ? (mr ? 'ऐकत आहे… बोला' : 'Listening… speak now') : mode === 'speaking' ? (mr ? 'बोलत आहे…' : 'Speaking…') : mode === 'waiting' ? (mr ? 'टॅप करा किंवा टाइप करा' : 'Tap or type your answer') : '';

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={close}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.25)' }}>
        <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, paddingBottom: 28, maxHeight: '75%' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
            <Ionicons name="mic-circle" size={26} color={colors.primary} style={{ marginRight: 8 }} />
            <Text style={{ fontWeight: '700', fontSize: 16, color: colors.text, flex: 1 }}>{mr ? 'व्हॉइस असिस्टंट' : 'Voice assistant'}</Text>
            <TouchableOpacity onPress={close} hitSlop={12}>
              <Ionicons name="close" size={26} color={colors.text} />
            </TouchableOpacity>
          </View>
          <ScrollView style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled">
            <Text style={{ fontSize: 18, color: colors.text, lineHeight: 26 }}>{q ? q.text : ''}</Text>
            {status ? (
              <Text style={{ color: mode === 'listening' ? colors.danger : colors.muted, marginTop: 10, fontWeight: '600' }}>
                {mode === 'listening' ? '● ' : ''}
                {status}
              </Text>
            ) : null}
            {heard ? <Text style={{ color: colors.primaryDark, marginTop: 6 }}>{(mr ? 'ऐकले: ' : 'Heard: ') + heard}</Text> : null}
            {micOff ? <Text style={{ color: colors.warning, marginTop: 6, fontSize: 12 }}>{phrases(lang).noMic}</Text> : null}

            {q && q.options && q.options.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 12 }}>
                {q.options.map((o) => (
                  <TouchableOpacity
                    key={String(o.key)}
                    onPress={() => answer({ option: o.key })}
                    style={{ borderWidth: 1, borderColor: colors.primary, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8, marginRight: 8, marginBottom: 8 }}
                  >
                    <Text style={{ color: colors.primary, fontWeight: '600' }}>{o.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}

            {q && q.input ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10 }}>
                <TextInput
                  value={typed}
                  onChangeText={setTyped}
                  placeholder={q.input === 'number' ? (mr ? 'रक्कम' : 'Amount') : mr ? 'उत्तर टाइप करा' : 'Type your answer'}
                  keyboardType={q.input === 'number' ? 'decimal-pad' : 'default'}
                  onSubmitEditing={() => typed.trim() && answer({ typed: typed.trim() })}
                  style={{ flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: colors.text, marginRight: 8 }}
                />
                <TouchableOpacity onPress={() => typed.trim() && answer({ typed: typed.trim() })} style={{ backgroundColor: colors.primary, borderRadius: 10, padding: 10 }}>
                  <Ionicons name="send" size={20} color="#fff" />
                </TouchableOpacity>
              </View>
            ) : null}
          </ScrollView>

          <View style={{ flexDirection: 'row', marginTop: 16 }}>
            {q && (q.options?.length || q.input) && !micOff ? (
              <TouchableOpacity
                onPress={() => {
                  answer({ retry: true }); // first, so it wins over the stopped listening
                  stopSpeaking();
                  stopListening();
                }}
                style={{ flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', backgroundColor: colors.primaryLight, borderRadius: 12, padding: 12, marginRight: 8 }}
              >
                <Ionicons name="mic" size={20} color={colors.primaryDark} style={{ marginRight: 6 }} />
                <Text style={{ color: colors.primaryDark, fontWeight: '700' }}>{mr ? 'पुन्हा बोला' : 'Speak again'}</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity onPress={close} style={{ flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12 }}>
              <Ionicons name="stop-circle-outline" size={20} color={colors.text} style={{ marginRight: 6 }} />
              <Text style={{ color: colors.text, fontWeight: '700' }}>{mr ? 'थांबा' : 'Stop'}</Text>
            </TouchableOpacity>
          </View>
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

