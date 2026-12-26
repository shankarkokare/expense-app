// Money for users (when the admin allows it): "I gave money" / "I took money", one question at a time, by voice or by tapping.
// Saved as the same lent / borrowed loans the Money section uses.
import React, { useEffect, useRef, useState } from 'react';
import { View, TouchableOpacity, ScrollView, Alert, ActivityIndicator } from 'react-native';
import { Text, TextInput } from '../../i18n/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { useAuth } from '../../context/AuthContext';
import { useLoans } from '../../hooks';
import { createLoan } from '../../services/db';
import { say, stopSpeaking, listenOnce, stopListening, micPermission, rupeesText } from '../../services/voice';
import { spokenNumber, freeText, yesNo, isStop, norm } from '../../voice/parse';
import { getLang, mrDigits } from '../../i18n';
import { todayISO, money, fmtDate } from '../../utils/format';
import { computeLoan } from '../../utils/loan';

const G = '#1B7F5A';
const DK = '#0E5E43';
const KINDS = {
  lent: { emoji: '🤝', en: 'I gave money', mr: 'मी पैसे दिले', sub: { en: 'Lent, to get back', mr: 'उसने दिले, परत मिळायचे' }, color: '#E65100', bg: '#FFF3E0', who: { en: 'Given to whom?', mr: 'कोणाला दिले?' } },
  borrowed: { emoji: '🙏', en: 'I took money', mr: 'मी पैसे घेतले', sub: { en: 'Borrowed, to give back', mr: 'उसने घेतले, परत द्यायचे' }, color: '#2D6CDF', bg: '#E3F2FD', who: { en: 'Taken from whom?', mr: 'कोणाकडून घेतले?' } },
};
const GAVE = ['gave', 'given', 'lent', 'lend', 'दिले', 'दिला', 'दिली', 'उसने दिले', 'उधार दिले'];
const TOOK = ['took', 'taken', 'borrowed', 'borrow', 'घेतले', 'घेतला', 'घेतली', 'उसने घेतले', 'उधार घेतले'];
const STEPS = ['kind', 'who', 'amount', 'interest', 'rate', 'confirm'];

export default function SimpleMoney({ navigation }) {
  const { profile } = useAuth();
  const insets = useSafeAreaInsets();
  const loans = useLoans(profile);
  const lang = getLang();
  const L = (en, mr) => (lang === 'mr' ? mr : en);
  const blank = { kind: null, who: '', amount: '', hasInterest: null, rate: '' };
  const [f, setF] = useState(blank);
  const [voiceOn, setVoiceOn] = useState(false);
  const [mode, setMode] = useState('idle');
  const [heard, setHeard] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const turn = useRef(0);
  const alive = useRef(true);
  useSpeechRecognitionEvent('result', (e) => {
    const t = e.results && e.results[0] ? e.results[0].transcript : '';
    if (t) setHeard(t);
  });

  const step = !f.kind ? 'kind' : !f.whoDone ? 'who' : !(Number(f.amount) > 0) || !f.amountDone ? 'amount' : f.hasInterest == null ? 'interest' : f.hasInterest && !f.rateDone ? 'rate' : 'confirm';
  const k = f.kind ? KINDS[f.kind] : null;
  const question = {
    kind: L('Did you give money or take money?', 'पैसे दिले की घेतले?'),
    who: k ? L(k.who.en, k.who.mr) : '',
    amount: L('How many rupees?', 'किती रुपये?'),
    interest: L('Is there interest?', 'व्याज आहे का?'),
    rate: L('Interest per month, in percent? e.g. 2', 'दरमहा किती टक्के व्याज? उदा. दोन'),
    confirm: L('Is this right?', 'बरोबर आहे का?'),
  }[step];
  const summary = () => (k ? `${L(k.en, k.mr)}. ${f.who}. ${rupeesText(Number(f.amount), lang)}. ${f.hasInterest ? L(`${f.rate}% a month`, `दरमहा ${f.rate} टक्के`) : L('No interest', 'व्याज नाही')}` : '');

  const understand = (alts) => {
    const text = norm(alts.join(' '));
    const n = spokenNumber(alts);
    const has = (ws) => ws.some((w) => text.includes(norm(w)));
    if (step === 'kind') {
      const kind = has(TOOK) ? 'borrowed' : has(GAVE) ? 'lent' : null;
      if (!kind) return null;
      return { kind, ...(n ? { amount: String(n), amountDone: true } : {}) };
    }
    if (step === 'who') {
      const name = (freeText(alts) || '').replace(/[\d₹,.]+|रुपये|रुपया|rupees?|ला|कडून|कडे/gi, ' ').replace(/\s+/g, ' ').trim();
      return name ? { who: name, whoDone: true, ...(n ? { amount: String(n), amountDone: true } : {}) } : null;
    }
    if (step === 'amount') return n ? { amount: String(n), amountDone: true } : null;
    if (step === 'interest') {
      const yn = yesNo(alts);
      if (n && n < 100) return { hasInterest: true, rate: String(n), rateDone: true };
      return yn == null ? null : { hasInterest: yn };
    }
    if (step === 'rate') return n && n < 100 ? { rate: String(n), rateDone: true } : null;
    if (step === 'confirm') {
      const yn = yesNo(alts);
      if (yn === true) return { __save: true };
      if (yn === false) return { __change: true };
    }
    return null;
  };
  const apply = (p) => {
    const { __save, __change, ...rest } = p;
    if (Object.keys(rest).length) setF((s) => ({ ...s, ...rest }));
    if (__save) save();
    if (__change) say(L('Tap the line you want to change.', 'जी ओळ बदलायची आहे तिच्यावर टॅप करा.'), lang);
  };
  const quiet = () => {
    turn.current++;
    stopListening();
    stopSpeaking();
    setMode('idle');
  };
  const tap = (p) => {
    quiet();
    apply(p);
  };
  const converse = async () => {
    const my = ++turn.current;
    stopListening();
    setHeard('');
    if (!voiceOn || done) return setMode('idle');
    setMode('speaking');
    await say(step === 'confirm' ? `${summary()}. ${question}` : question, lang);
    for (let i = 0; i < 3; i++) {
      if (turn.current !== my || !alive.current) return;
      setMode('listening');
      const { alts, denied } = await listenOnce(lang, 9000);
      if (turn.current !== my || !alive.current) return;
      if (denied) {
        setVoiceOn(false);
        return setMode('idle');
      }
      if (!alts.length) continue;
      if (isStop(alts)) return navigation.goBack();
      const p = understand(alts);
      if (p) {
        turn.current++;
        setMode('idle');
        return apply(p);
      }
      setMode('speaking');
      await say(L('Sorry, I did not understand. Please say it again or tap.', 'माफ करा, समजले नाही. पुन्हा सांगा किंवा टॅप करा.'), lang);
    }
    if (turn.current === my) setMode('idle');
  };
  useEffect(() => {
    if (!voiceOn) return undefined;
    const t = setTimeout(converse, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, voiceOn, done]);
  useEffect(
    () => () => {
      alive.current = false;
      turn.current++;
      stopListening();
      stopSpeaking();
    },
    []
  );
  const startVoice = async () => {
    if (!(await micPermission())) return Alert.alert(L('Microphone', 'मायक्रोफोन'), L('Allow the microphone to speak.', 'बोलण्यासाठी मायक्रोफोनला परवानगी द्या.'));
    if (voiceOn) converse();
    else setVoiceOn(true);
  };
  const listenInto = async (cb) => {
    if (!(await micPermission())) return;
    quiet();
    const my = turn.current;
    setMode('listening');
    const { alts } = await listenOnce(lang, 9000);
    if (turn.current !== my) return;
    setMode('idle');
    if (alts.length) cb(freeText(alts) || alts[0]);
  };

  const save = async () => {
    if (busy) return;
    quiet();
    setBusy(true);
    try {
      await createLoan(profile, {
        type: f.kind,
        partyType: 'friend',
        partyName: f.who,
        partyPhone: '',
        principal: Number(f.amount),
        interestType: f.hasInterest ? 'simple' : 'none',
        rate: f.hasInterest ? Number(f.rate) || 0 : 0,
        ratePer: 'month',
        startDate: todayISO(),
        dueDate: '',
        notes: '',
        isNew: true,
        repaymentType: 'onetime',
      });
      setDone(true);
      if (voiceOn) say(L('Saved.', 'जतन झाले.'), lang);
    } catch (e) {
      Alert.alert(L('Not saved', 'जतन झाले नाही'), e.message);
    } finally {
      setBusy(false);
    }
  };

  // ---------- screen ----------
  const Big = ({ title, emoji, onPress, primary, disabled, color }) => (
    <TouchableOpacity disabled={disabled} onPress={onPress} activeOpacity={0.85} style={{ flex: 1, backgroundColor: primary ? (disabled ? '#B9C4BE' : color || G) : '#fff', borderWidth: primary ? 0 : 2, borderColor: '#E3E8E5', borderRadius: 22, paddingVertical: 15, alignItems: 'center', marginTop: 12 }}>
      <Text style={{ fontSize: 18, fontWeight: '800', color: primary ? '#fff' : '#1A1F1C' }}>{emoji ? `${emoji} ` : ''}{title}</Text>
    </TouchableOpacity>
  );
  const Mic = ({ onText }) => (
    <TouchableOpacity onPress={() => listenInto(onText)} style={{ width: 52, height: 52, borderRadius: 26, marginLeft: 8, backgroundColor: mode === 'listening' ? '#E53935' : DK, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name="mic" size={24} color="#fff" />
    </TouchableOpacity>
  );
  const box = { flex: 1, backgroundColor: '#fff', borderRadius: 18, borderWidth: 2, borderColor: G, padding: 12, fontSize: 20 };
  const mine = (loans || []).filter((x) => x.status === 'active' && x.createdBy === profile.id);

  let body;
  if (done)
    body = (
      <View style={{ alignItems: 'center', marginTop: 30 }}>
        <Text style={{ fontSize: 70 }}>✅</Text>
        <Text style={{ fontSize: 24, fontWeight: '800', color: '#1A1F1C', marginTop: 6 }}>{L('Saved!', 'जतन झाले!')}</Text>
        <View style={{ flexDirection: 'row', gap: 12, alignSelf: 'stretch', marginTop: 16 }}>
          <Big primary emoji="➕" title={L('Add another', 'आणखी नोंद')} onPress={() => (setDone(false), setF(blank))} />
          <Big emoji="🏠" title={L('Home', 'होम')} onPress={() => navigation.goBack()} />
        </View>
      </View>
    );
  else if (step === 'kind')
    body = (
      <View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 }}>
          {Object.entries(KINDS).map(([key, x]) => (
            <TouchableOpacity key={key} activeOpacity={0.85} onPress={() => tap({ kind: key })} style={{ width: '48%', backgroundColor: x.bg, borderRadius: 24, borderWidth: 2, borderColor: x.color + '33', alignItems: 'center', paddingVertical: 20, paddingHorizontal: 6 }}>
              <Text style={{ fontSize: 56 }}>{x.emoji}</Text>
              <Text style={{ fontSize: 19, fontWeight: '800', color: x.color, textAlign: 'center' }}>{L(x.en, x.mr)}</Text>
              <Text style={{ fontSize: 12, color: '#6B7570', textAlign: 'center' }}>{L(x.sub.en, x.sub.mr)}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {mine.length ? (
          <View style={{ marginTop: 20 }}>
            <Text style={{ fontSize: 16, fontWeight: '800', color: '#1A1F1C', marginBottom: 8 }}>{L('Open now', 'चालू नोंदी')}</Text>
            {mine.slice(0, 8).map((x) => {
              const c = computeLoan(x);
              const kk = KINDS[x.type];
              return (
                <TouchableOpacity key={x.id} onPress={() => navigation.navigate('LoanDetail', { id: x.id })} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 18, padding: 12, marginBottom: 8, borderLeftWidth: 6, borderLeftColor: kk.color }}>
                  <Text style={{ fontSize: 26, marginRight: 10 }}>{kk.emoji}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '800', fontSize: 16, color: '#1A1F1C' }}>{x.partyName}</Text>
                    <Text style={{ fontSize: 12, color: kk.color, fontWeight: '700' }}>{x.type === 'lent' ? L('To get back', 'परत मिळायचे') : L('To give back', 'परत द्यायचे')} · {fmtDate(x.startDate)}</Text>
                  </View>
                  <Text style={{ fontWeight: '800', fontSize: 16, color: '#1A1F1C' }}>{money(c.outstanding)}</Text>
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity onPress={() => navigation.navigate('Money')} style={{ alignItems: 'center', paddingVertical: 10 }}>
              <Text style={{ color: G, fontWeight: '800' }}>{L('Open the full Money section ›', 'संपूर्ण पैसे विभाग उघडा ›')}</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>
    );
  else if (step === 'who')
    body = (
      <View style={{ marginTop: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <TextInput value={f.who} onChangeText={(v) => setF((s) => ({ ...s, who: v }))} placeholder={L('Name', 'नाव')} style={box} />
          <Mic onText={(t) => setF((s) => ({ ...s, who: t }))} />
        </View>
        <Big primary title={`${L('Next', 'पुढे')} ›`} disabled={!f.who.trim()} onPress={() => tap({ whoDone: true })} />
      </View>
    );
  else if (step === 'amount')
    body = <Pad lang={lang} L={L} value={f.amount} setValue={(v) => setF((s) => ({ ...s, amount: v }))} onDone={() => tap({ amountDone: true })} />;
  else if (step === 'interest')
    body = (
      <View style={{ flexDirection: 'row', gap: 12, marginTop: 10 }}>
        <Big emoji="🙅" title={L('No interest', 'व्याज नाही')} onPress={() => tap({ hasInterest: false })} />
        <Big primary emoji="📈" title={L('Yes, interest', 'हो, व्याज आहे')} onPress={() => tap({ hasInterest: true })} />
      </View>
    );
  else if (step === 'rate')
    body = (
      <View style={{ marginTop: 16 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {['1', '1.5', '2', '2.5', '3'].map((r) => (
            <TouchableOpacity key={r} onPress={() => tap({ rate: r, rateDone: true })} style={{ width: '30%', backgroundColor: '#fff', borderWidth: 2, borderColor: '#E3E8E5', borderRadius: 18, paddingVertical: 14, alignItems: 'center' }}>
              <Text style={{ fontSize: 22, fontWeight: '800', color: '#1A1F1C' }}>{lang === 'mr' ? mrDigits(r) : r}%</Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 12 }}>
          <TextInput value={f.rate} onChangeText={(v) => setF((s) => ({ ...s, rate: v.replace(/[^0-9.]/g, '') }))} keyboardType="decimal-pad" placeholder={L('Other %', 'दुसरे %')} style={box} />
        </View>
        <Big primary title={`${L('Next', 'पुढे')} ›`} disabled={!(Number(f.rate) > 0)} onPress={() => tap({ rateDone: true })} />
      </View>
    );
  else {
    const rows = [
      [k.emoji, L('Type', 'प्रकार'), L(k.en, k.mr), { ...blank }],
      ['👤', f.kind === 'lent' ? L('To', 'कोणाला') : L('From', 'कोणाकडून'), f.who, { whoDone: false }],
      ['💰', L('Amount', 'रक्कम'), money(Number(f.amount)), { amountDone: false }],
      ['📈', L('Interest', 'व्याज'), f.hasInterest ? L(`${f.rate}% a month`, `दरमहा ${f.rate}%`) : L('No interest', 'व्याज नाही'), { hasInterest: null, rateDone: false }],
      ['📅', L('Date', 'तारीख'), L('Today', 'आज'), null],
    ];
    body = (
      <View>
        <View style={{ backgroundColor: '#fff', borderRadius: 24, paddingHorizontal: 14, marginTop: 14, elevation: 2 }}>
          {rows.map(([e, l, v, clear], i) => (
            <TouchableOpacity key={l} disabled={!clear} onPress={() => tap(clear)} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: '#EEF1EF' }}>
              <Text style={{ fontSize: 26, width: 40, textAlign: 'center' }}>{e}</Text>
              <Text style={{ fontSize: 13, color: '#6B7570', width: 72 }}>{l}</Text>
              <Text style={{ flex: 1, fontSize: 17, fontWeight: '800', color: '#1A1F1C' }}>{v}</Text>
              {clear ? <Ionicons name="create-outline" size={18} color="#9AA39F" /> : null}
            </TouchableOpacity>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Big emoji="✖️" title={L('Start again', 'पुन्हा')} onPress={() => tap({ ...blank })} />
          <TouchableOpacity onPress={save} disabled={busy} style={{ flex: 1.4, backgroundColor: G, borderRadius: 22, paddingVertical: 15, alignItems: 'center', marginTop: 12 }}>
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={{ fontSize: 18, fontWeight: '800', color: '#fff' }}>✅ {L('Yes, save', 'हो, जतन करा')}</Text>}
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#F2F6F4' }}>
      <View style={{ backgroundColor: G, paddingTop: insets.top + 10, paddingHorizontal: 18, paddingBottom: 16, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, flexDirection: 'row', alignItems: 'center' }}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#ffffff26', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="close" size={22} color="#fff" />
        </TouchableOpacity>
        <Text style={{ flex: 1, color: '#fff', fontSize: 18, fontWeight: '800', marginHorizontal: 10 }}>👛 {k ? L(k.en, k.mr) : L('Money', 'पैसे')}</Text>
        {voiceOn ? (
          <TouchableOpacity onPress={() => (quiet(), setVoiceOn(false))} style={{ height: 40, borderRadius: 20, paddingHorizontal: 12, backgroundColor: '#ffffff26', alignItems: 'center', justifyContent: 'center', flexDirection: 'row' }}>
            <Ionicons name="volume-mute" size={18} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '800', marginLeft: 4 }}>{L('Voice off', 'आवाज बंद')}</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity onPress={startVoice} style={{ height: 40, borderRadius: 20, paddingHorizontal: 12, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', flexDirection: 'row' }}>
            <Ionicons name="mic" size={18} color={DK} />
            <Text style={{ color: DK, fontWeight: '800', marginLeft: 4 }}>{L('Speak', 'बोला')}</Text>
          </TouchableOpacity>
        )}
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 120 }} keyboardShouldPersistTaps="handled">
        {!done ? (
          <View style={{ backgroundColor: '#fff', borderRadius: 20, padding: 13, marginTop: 16, elevation: 2 }}>
            <Text style={{ fontSize: 21, fontWeight: '800', color: '#1A1F1C' }}>{question}</Text>
            {voiceOn ? (
              <Text style={{ fontSize: 13, color: mode === 'listening' ? '#E53935' : '#6B7570', marginTop: 4, fontWeight: '700' }}>
                {mode === 'listening' ? (heard ? `${L('Heard', 'ऐकले')}: "${heard}"` : `🎤 ${L('Listening… speak now', 'ऐकत आहे… बोला')}`) : mode === 'speaking' ? L('Speaking…', 'बोलत आहे…') : ''}
              </Text>
            ) : step === 'kind' ? (
              <Text style={{ fontSize: 13, color: '#6B7570', marginTop: 4 }}>{L('Tap "Speak" to do it by voice', 'आवाजाने करण्यासाठी "बोला" दाबा')}</Text>
            ) : null}
          </View>
        ) : null}
        {body}
      </ScrollView>
    </View>
  );
}

function Pad({ lang, L, value, setValue, onDone }) {
  const n = Number(value) || 0;
  const press = (k) => {
    if (k === 'del') return setValue(String(value || '').slice(0, -1));
    if (k === 'ok') return n > 0 && onDone();
    if (String(value || '').length >= 9) return;
    setValue((String(value || '') + k).replace(/^0+/, ''));
  };
  const shown = n ? n.toLocaleString('en-IN') : '0';
  return (
    <View>
      <View style={{ backgroundColor: '#fff', borderRadius: 24, padding: 16, alignItems: 'center', marginTop: 14, elevation: 2 }}>
        <Text style={{ fontSize: 44, fontWeight: '800', color: G }}>₹ {lang === 'mr' ? mrDigits(shown) : shown}</Text>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: 14 }}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok'].map((k) => (
          <TouchableOpacity key={k} onPress={() => press(k)} activeOpacity={0.7} style={{ width: '31.5%', height: 58, borderRadius: 18, marginBottom: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: k === 'ok' ? (n > 0 ? G : '#B9C4BE') : '#fff', elevation: k === 'ok' ? 0 : 1 }}>
            {k === 'del' ? <Ionicons name="backspace-outline" size={26} color="#1A1F1C" /> : k === 'ok' ? <Ionicons name="checkmark" size={30} color="#fff" /> : <Text style={{ fontSize: 26, fontWeight: '800', color: '#1A1F1C' }}>{k}</Text>}
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}
