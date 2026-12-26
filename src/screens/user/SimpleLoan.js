// Bank loans for users (when the admin allows it): add a loan one question at a time, by voice or by tapping.
// Saved as the same bank loans the Loans section uses.
import React, { useEffect, useRef, useState } from 'react';
import { View, TouchableOpacity, ScrollView, Alert, ActivityIndicator } from 'react-native';
import { Text, TextInput } from '../../i18n/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { useAuth } from '../../context/AuthContext';
import { useBankLoans } from '../../hooks';
import { saveBankLoan } from '../../services/plan';
import { say, stopSpeaking, listenOnce, stopListening, micPermission, rupeesText } from '../../services/voice';
import { spokenNumber, freeText, yesNo, isStop, norm, pickOption } from '../../voice/parse';
import { getLang, mrDigits } from '../../i18n';
import { money } from '../../utils/format';

const G = '#1B7F5A';
const DK = '#0E5E43';
const TYPES = [
  { key: 'gold', emoji: '🪙', en: 'Gold loan', mr: 'सोने तारण कर्ज', words: ['gold', 'सोने', 'सोन्याचे', 'गोल्ड'] },
  { key: 'home', emoji: '🏠', en: 'Home loan', mr: 'गृह कर्ज', words: ['home', 'house', 'घर', 'गृह', 'घराचे'] },
  { key: 'personal', emoji: '👤', en: 'Personal loan', mr: 'वैयक्तिक कर्ज', words: ['personal', 'वैयक्तिक', 'पर्सनल'] },
  { key: 'vehicle', emoji: '🚜', en: 'Vehicle loan', mr: 'वाहन कर्ज', words: ['vehicle', 'tractor', 'car', 'bike', 'वाहन', 'ट्रॅक्टर', 'गाडी'] },
  { key: 'business', emoji: '💼', en: 'Business loan', mr: 'व्यवसाय कर्ज', words: ['business', 'व्यवसाय', 'धंदा'] },
  { key: 'other', emoji: '📄', en: 'Other loan', mr: 'इतर कर्ज', words: ['other', 'इतर', 'पीक', 'crop', 'दुसरे'] },
];
const BANKS = ['SBI', 'Bank of Maharashtra', 'HDFC Bank', 'ICICI Bank', 'Muthoot Finance', 'Manappuram', 'Co-op Bank', 'Sahakari Society'];
const DONT = ['dont know', "don't know", 'no', 'माहीत नाही', 'माहिती नाही', 'नाही', 'नंतर', 'later', 'skip'];

export default function SimpleLoan({ navigation }) {
  const { profile } = useAuth();
  const insets = useSafeAreaInsets();
  const loans = useBankLoans(true);
  const lang = getLang();
  const L = (en, mr) => (lang === 'mr' ? mr : en);
  const blank = { type: null, lender: '', loanAmount: '', hasEmi: null, emi: '', emiDay: '', grams: '', rate: '' };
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

  const gold = f.type === 'gold';
  const step = !f.type
    ? 'type'
    : !f.lenderDone
    ? 'lender'
    : !f.amountDone
    ? 'amount'
    : gold && !f.gramsDone
    ? 'grams'
    : f.hasEmi == null
    ? 'hasEmi'
    : f.hasEmi && !f.emiDone
    ? 'emi'
    : f.hasEmi && !f.dayDone
    ? 'day'
    : !f.rateDone
    ? 'rate'
    : 'confirm';
  const t = f.type ? TYPES.find((x) => x.key === f.type) : null;
  const question = {
    type: L('Which loan?', 'कोणते कर्ज?'),
    lender: L('Which bank or lender?', 'कोणत्या बँकेचे / कोणाकडून?'),
    amount: L('Loan amount, in rupees?', 'कर्ज किती रुपयांचे?'),
    grams: L('How many grams of gold? Say "don\'t know" to skip', 'किती ग्रॅम सोने ठेवले? माहीत नसल्यास "माहीत नाही" म्हणा'),
    hasEmi: L('Is there a monthly EMI?', 'दर महिन्याला हप्ता (EMI) आहे का?'),
    emi: L('EMI amount per month?', 'महिन्याचा हप्ता किती रुपये?'),
    day: L('On which date of the month is the EMI?', 'हप्ता महिन्याच्या किती तारखेला?'),
    rate: L('Interest per year, in percent? Say "don\'t know" to skip', 'वर्षाला किती टक्के व्याज? माहीत नसल्यास "माहीत नाही" म्हणा'),
    confirm: L('Is this right?', 'बरोबर आहे का?'),
  }[step];
  const summary = () =>
    [t && L(t.en, t.mr), f.lender, rupeesText(Number(f.loanAmount), lang), gold && f.grams ? `${f.grams} ${L('grams', 'ग्रॅम')}` : null, f.hasEmi ? `${L('EMI', 'हप्ता')} ${rupeesText(Number(f.emi), lang)}, ${L('date', 'तारीख')} ${f.emiDay}` : L('No EMI', 'हप्ता नाही'), f.rate ? `${f.rate} ${L('percent', 'टक्के')}` : null].filter(Boolean).join('. ');

  const understand = (alts) => {
    const text = norm(alts.join(' '));
    const n = spokenNumber(alts);
    const has = (ws) => ws.some((w) => text.includes(norm(w)));
    if (step === 'type') {
      const x = TYPES.find((y) => has(y.words));
      return x ? { type: x.key } : null;
    }
    if (step === 'lender') {
      const k = pickOption(alts, BANKS.map((b) => ({ key: b, label: b, words: [b] })));
      const name = k || (freeText(alts) || '').replace(/[\d₹,.]+/g, '').trim();
      return name ? { lender: name, lenderDone: true } : null;
    }
    if (step === 'amount') return n ? { loanAmount: String(n), amountDone: true } : null;
    if (step === 'grams') return n ? { grams: String(n), gramsDone: true } : has(DONT) ? { gramsDone: true } : null;
    if (step === 'hasEmi') {
      if (n) return { hasEmi: true, emi: String(n), emiDone: true };
      const yn = yesNo(alts);
      return yn == null ? null : { hasEmi: yn };
    }
    if (step === 'emi') return n ? { emi: String(n), emiDone: true } : null;
    if (step === 'day') return n && n >= 1 && n <= 31 ? { emiDay: String(n), dayDone: true } : null;
    if (step === 'rate') return n && n < 60 ? { rate: String(n), rateDone: true } : has(DONT) ? { rateDone: true } : null;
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
    const tm = setTimeout(converse, 300);
    return () => clearTimeout(tm);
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
    const num = (v) => (v === '' || v == null ? null : Number(v));
    try {
      await saveBankLoan(null, profile, {
        type: f.type,
        lender: f.lender.trim(),
        accountNo: '',
        borrower: profile.name,
        loanAmount: Number(f.loanAmount),
        principalPending: Number(f.loanAmount),
        emi: f.hasEmi ? num(f.emi) : null,
        emiDay: f.hasEmi ? num(f.emiDay) : null,
        interestRate: num(f.rate),
        interestDate: null,
        renewalRequired: gold,
        renewalDate: null,
        processingFee: null,
        startDate: null,
        tenureMonths: null,
        goldGrams: gold ? num(f.grams) : null,
        note: '',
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
  const Big = ({ title, emoji, onPress, primary, disabled }) => (
    <TouchableOpacity disabled={disabled} onPress={onPress} activeOpacity={0.85} style={{ flex: 1, backgroundColor: primary ? (disabled ? '#B9C4BE' : G) : '#fff', borderWidth: primary ? 0 : 2, borderColor: '#E3E8E5', borderRadius: 22, paddingVertical: 15, alignItems: 'center', marginTop: 12 }}>
      <Text style={{ fontSize: 18, fontWeight: '800', color: primary ? '#fff' : '#1A1F1C' }}>{emoji ? `${emoji} ` : ''}{title}</Text>
    </TouchableOpacity>
  );
  const Mic = ({ onText }) => (
    <TouchableOpacity onPress={() => listenInto(onText)} style={{ width: 52, height: 52, borderRadius: 26, marginLeft: 8, backgroundColor: mode === 'listening' ? '#E53935' : DK, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name="mic" size={24} color="#fff" />
    </TouchableOpacity>
  );
  const NumberStep = ({ k, doneKey, skip, suffix }) => (
    <View>
      <Pad lang={lang} value={f[k]} setValue={(v) => setF((s) => ({ ...s, [k]: v }))} onDone={() => tap({ [doneKey]: true })} suffix={suffix} />
      {skip ? <Big emoji="🙅" title={L("Don't know, skip", 'माहीत नाही, पुढे')} onPress={() => tap({ [k]: '', [doneKey]: true })} /> : null}
    </View>
  );
  const mine = (loans || []).filter((x) => x.status !== 'closed' && x.createdBy === profile.id);

  let body;
  if (done)
    body = (
      <View style={{ alignItems: 'center', marginTop: 30 }}>
        <Text style={{ fontSize: 70 }}>✅</Text>
        <Text style={{ fontSize: 24, fontWeight: '800', color: '#1A1F1C', marginTop: 6 }}>{L('Loan saved!', 'कर्ज जतन झाले!')}</Text>
        <View style={{ flexDirection: 'row', gap: 12, alignSelf: 'stretch', marginTop: 16 }}>
          <Big primary emoji="➕" title={L('Add another', 'आणखी कर्ज')} onPress={() => (setDone(false), setF(blank))} />
          <Big emoji="🏠" title={L('Home', 'होम')} onPress={() => navigation.goBack()} />
        </View>
      </View>
    );
  else if (step === 'type')
    body = (
      <View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: 14 }}>
          {TYPES.map((x) => (
            <TouchableOpacity key={x.key} activeOpacity={0.85} onPress={() => tap({ type: x.key })} style={{ width: '48%', backgroundColor: '#fff', borderRadius: 24, borderWidth: 2, borderColor: '#E3E8E5', alignItems: 'center', paddingVertical: 16, marginBottom: 12 }}>
              <Text style={{ fontSize: 50 }}>{x.emoji}</Text>
              <Text style={{ fontSize: 17, fontWeight: '800', color: '#1A1F1C', textAlign: 'center' }}>{L(x.en, x.mr)}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {mine.length ? (
          <View style={{ marginTop: 8 }}>
            <Text style={{ fontSize: 16, fontWeight: '800', color: '#1A1F1C', marginBottom: 8 }}>{L('My loans', 'माझी कर्जे')}</Text>
            {mine.slice(0, 8).map((x) => {
              const y = TYPES.find((z) => z.key === x.type) || TYPES[5];
              return (
                <TouchableOpacity key={x.id} onPress={() => navigation.navigate('BankLoanDetail', { id: x.id })} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 18, padding: 12, marginBottom: 8 }}>
                  <Text style={{ fontSize: 28, marginRight: 10 }}>{y.emoji}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '800', fontSize: 16, color: '#1A1F1C' }}>{x.lender}</Text>
                    <Text style={{ fontSize: 12, color: '#6B7570' }}>{L(y.en, y.mr)}{x.emi ? ` · ${L('EMI', 'हप्ता')} ${money(x.emi)}` : ''}</Text>
                  </View>
                  <Text style={{ fontWeight: '800', fontSize: 16, color: '#1A1F1C' }}>{money(x.principalPending != null ? x.principalPending : x.loanAmount)}</Text>
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity onPress={() => navigation.navigate('BankLoans')} style={{ alignItems: 'center', paddingVertical: 10 }}>
              <Text style={{ color: G, fontWeight: '800' }}>{L('Open all loans ›', 'सर्व कर्जे उघडा ›')}</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>
    );
  else if (step === 'lender')
    body = (
      <View style={{ marginTop: 14 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {BANKS.map((b) => (
            <TouchableOpacity key={b} onPress={() => tap({ lender: b, lenderDone: true })} style={{ backgroundColor: '#fff', borderWidth: 2, borderColor: '#E3E8E5', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 }}>
              <Text style={{ fontWeight: '800', fontSize: 15, color: '#1A1F1C' }}>🏦 {b}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 14 }}>
          <TextInput value={f.lender} onChangeText={(v) => setF((s) => ({ ...s, lender: v }))} placeholder={L('Other bank / lender', 'दुसरी बँक / कोणाकडून')} style={{ flex: 1, backgroundColor: '#fff', borderRadius: 18, borderWidth: 2, borderColor: G, padding: 12, fontSize: 18 }} />
          <Mic onText={(x) => setF((s) => ({ ...s, lender: x }))} />
        </View>
        <Big primary title={`${L('Next', 'पुढे')} ›`} disabled={!f.lender.trim()} onPress={() => tap({ lenderDone: true })} />
      </View>
    );
  else if (step === 'amount') body = <NumberStep k="loanAmount" doneKey="amountDone" />;
  else if (step === 'grams') body = <NumberStep k="grams" doneKey="gramsDone" skip suffix={L('g', 'ग्रॅ')} />;
  else if (step === 'hasEmi')
    body = (
      <View style={{ flexDirection: 'row', gap: 12, marginTop: 10 }}>
        <Big emoji="🙅" title={L('No EMI', 'हप्ता नाही')} onPress={() => tap({ hasEmi: false })} />
        <Big primary emoji="📅" title={L('Yes, EMI', 'हो, हप्ता आहे')} onPress={() => tap({ hasEmi: true })} />
      </View>
    );
  else if (step === 'emi') body = <NumberStep k="emi" doneKey="emiDone" />;
  else if (step === 'day')
    body = (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
        {Array.from({ length: 31 }, (_, i) => String(i + 1)).map((d) => (
          <TouchableOpacity key={d} onPress={() => tap({ emiDay: d, dayDone: true })} style={{ width: '12.4%', aspectRatio: 1, backgroundColor: f.emiDay === d ? G : '#fff', borderRadius: 12, borderWidth: 2, borderColor: f.emiDay === d ? G : '#E3E8E5', alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontWeight: '800', fontSize: 16, color: f.emiDay === d ? '#fff' : '#1A1F1C' }}>{lang === 'mr' ? mrDigits(d) : d}</Text>
          </TouchableOpacity>
        ))}
      </View>
    );
  else if (step === 'rate') body = <NumberStep k="rate" doneKey="rateDone" skip suffix="%" />;
  else {
    const rows = [
      [t.emoji, L('Loan', 'कर्ज'), L(t.en, t.mr), { ...blank }],
      ['🏦', L('Bank', 'बँक'), f.lender, { lenderDone: false }],
      ['💰', L('Amount', 'रक्कम'), money(Number(f.loanAmount)), { amountDone: false }],
      gold && ['🪙', L('Gold', 'सोने'), f.grams ? `${f.grams} ${L('g', 'ग्रॅ')}` : '—', { gramsDone: false }],
      ['📅', L('EMI', 'हप्ता'), f.hasEmi ? `${money(Number(f.emi))} · ${L('date', 'तारीख')} ${f.emiDay}` : L('No EMI', 'हप्ता नाही'), { hasEmi: null, emiDone: false, dayDone: false }],
      ['📈', L('Interest', 'व्याज'), f.rate ? `${f.rate}% ${L('a year', 'वार्षिक')}` : '—', { rateDone: false }],
    ].filter(Boolean);
    body = (
      <View>
        <View style={{ backgroundColor: '#fff', borderRadius: 24, paddingHorizontal: 14, marginTop: 14, elevation: 2 }}>
          {rows.map(([e, l, v, clear], i) => (
            <TouchableOpacity key={l} onPress={() => tap(clear)} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: '#EEF1EF' }}>
              <Text style={{ fontSize: 26, width: 40, textAlign: 'center' }}>{e}</Text>
              <Text style={{ fontSize: 13, color: '#6B7570', width: 64 }}>{l}</Text>
              <Text style={{ flex: 1, fontSize: 17, fontWeight: '800', color: '#1A1F1C' }}>{v}</Text>
              <Ionicons name="create-outline" size={18} color="#9AA39F" />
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
        <Text style={{ flex: 1, color: '#fff', fontSize: 18, fontWeight: '800', marginHorizontal: 10 }} numberOfLines={1}>🏦 {t ? L(t.en, t.mr) : L('Loans', 'कर्जे')}</Text>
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
            ) : step === 'type' ? (
              <Text style={{ fontSize: 13, color: '#6B7570', marginTop: 4 }}>{L('Tap "Speak" to do it by voice', 'आवाजाने करण्यासाठी "बोला" दाबा')}</Text>
            ) : null}
          </View>
        ) : null}
        {body}
      </ScrollView>
    </View>
  );
}

function Pad({ lang, value, setValue, onDone, suffix }) {
  const v = String(value || '');
  const n = Number(v) || 0;
  const press = (k) => {
    if (k === 'del') return setValue(v.slice(0, -1));
    if (k === 'ok') return n > 0 && onDone();
    if (k === '.' && v.includes('.')) return;
    if (v.length >= 10) return;
    setValue((v + k).replace(/^0+(?=\d)/, ''));
  };
  const shown = n ? (suffix ? v : n.toLocaleString('en-IN')) : '0';
  return (
    <View>
      <View style={{ backgroundColor: '#fff', borderRadius: 24, padding: 16, alignItems: 'center', marginTop: 14, elevation: 2 }}>
        <Text style={{ fontSize: 42, fontWeight: '800', color: G }}>{suffix ? '' : '₹ '}{lang === 'mr' ? mrDigits(shown) : shown}{suffix ? ` ${suffix}` : ''}</Text>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: 14 }}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', suffix ? '.' : 'del', '0', 'ok'].map((k) => (
          <TouchableOpacity key={k} onPress={() => press(k)} activeOpacity={0.7} style={{ width: '31.5%', height: 56, borderRadius: 18, marginBottom: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: k === 'ok' ? (n > 0 ? G : '#B9C4BE') : '#fff', elevation: k === 'ok' ? 0 : 1 }}>
            {k === 'del' ? <Ionicons name="backspace-outline" size={26} color="#1A1F1C" /> : k === 'ok' ? <Ionicons name="checkmark" size={30} color="#fff" /> : <Text style={{ fontSize: 26, fontWeight: '800', color: '#1A1F1C' }}>{k}</Text>}
          </TouchableOpacity>
        ))}
      </View>
      {suffix ? (
        <TouchableOpacity onPress={() => press('del')} style={{ alignSelf: 'center', padding: 6 }}>
          <Ionicons name="backspace-outline" size={24} color="#6B7570" />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
