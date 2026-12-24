// Voice-first expense for users: one question per screen, a picture on every answer, spoken in the user's language.
// Every step can be spoken or tapped. A whole sentence ("खताचे पाचशे रुपये") fills several steps at once.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, TouchableOpacity, ScrollView, Alert, ActivityIndicator } from 'react-native';
import { Text, TextInput } from '../../i18n/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { useAuth } from '../../context/AuthContext';
import { useCrops, useEvents } from '../../hooks';
import { useTypeLists, eventItemsFor } from '../../components/ExpenseTypeFields';
import { createExpense, uploadBill, isDuplicateError } from '../../services/db';
import { say, stopSpeaking, listenOnce, stopListening, micPermission, rupeesText } from '../../services/voice';
import { pickOption, spokenNumber, freeText, yesNo, isStop, norm, WORDS } from '../../voice/parse';
import { getLang, trText, mrDigits, latinToDev } from '../../i18n';
import { todayISO } from '../../utils/format';
import { TYPES, FARM_WORK_EMOJI, FARM_WORK_WORDS, cropEmoji, itemEmoji } from './simpleShared';
import { parseFarmLines } from '../../voice/farmLines';

const G = '#1B7F5A';
const DK = '#0E5E43';
const ORDER = ['type', 'crop', 'work', 'fert', 'event', 'item', 'amount', 'photo', 'confirm'];
const mrName = (s) => trText(String(s || ''));
// farm / crop names: Marathi word, else Marathi letters ("Kholag" → "खोलग")
const placeName = (s) => {
  const t = trText(String(s || ''));
  return getLang() === 'mr' && t === s && /[A-Za-z]/.test(s || '') ? latinToDev(s) : t;
};
const UNIT_MR = { Bag: 'पोती', Kg: 'किलो', Litre: 'लिटर', Ton: 'टन' };
const BILL_WORDS = ['as per bill', 'bill', 'dont know', "don't know", 'later', 'बिलाप्रमाणे', 'बिल प्रमाणे', 'बिलानुसार', 'माहीत नाही', 'माहिती नाही', 'नंतर', 'बिल'];
const has = (text, words) => words.some((w) => text.includes(norm(w)));

export default function SimpleExpense({ navigation, route }) {
  const { profile } = useAuth();
  const insets = useSafeAreaInsets();
  const lang = getLang();
  const L = (en, mr) => (lang === 'mr' ? mr : en);
  const lists = useTypeLists();
  const crops = useCrops();
  const events = useEvents(profile);

  const [f, setF] = useState({ category: route.params?.category || null, bill: undefined });
  const [voiceOn, setVoiceOn] = useState(true);
  const [mode, setMode] = useState('idle'); // speaking | listening | idle
  const [heard, setHeard] = useState('');
  const [other, setOther] = useState(false);
  const [otherText, setOtherText] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const turn = useRef(0);
  const alive = useRef(true);

  useSpeechRecognitionEvent('result', (e) => {
    const t = e.results && e.results[0] ? e.results[0].transcript : '';
    if (t) setHeard(t);
  });

  // ---------- choices ----------
  const activeCrops = (crops || []).filter((c) => c.status === 'active');
  const activeEvents = (events || []).filter((e) => e.status === 'active');
  const typeOpts = TYPES.map((t) => ({ key: t.key, label: L(t.en, t.mr), emoji: t.emoji, color: t.color, bg: t.bg, words: [t.en, t.mr, ...t.words] }));
  const cropOpts = activeCrops.map((c) => ({ key: c.id, label: `${mrName(c.cropName)} · ${placeName(c.farmName)}`, emoji: cropEmoji(c.cropName), words: [c.cropName, mrName(c.cropName), c.farmName, placeName(c.farmName), `${c.cropName} ${c.farmName}`], crop: c }));
  const cropsForParser = activeCrops.map((c) => ({ ...c, words: { crop: [c.cropName, mrName(c.cropName)], farm: [c.farmName, placeName(c.farmName)] } }));
  const fertsForParser = (lists.fertilizers || []).map((x) => ({ ...x, mr: mrName(x.label) }));
  const lineUnit = (u) => (getLang() === 'mr' ? UNIT_MR[u] || u : u);
  const lineText = (l) => `${mrName(l.itemName)}${l.qty ? ` · ${l.qty} ${lineUnit(l.unit)}` : ''}`;
  const suggested = (f.lines || []).reduce((t, l) => t + (l.qty && l.rate ? l.qty * l.rate : 0), 0);
  const workOpts = (lists.farmTypes || []).map((w) => ({ key: w.key, label: mrName(w.label), emoji: FARM_WORK_EMOJI[w.key] || '🌾', words: [w.label, mrName(w.label), ...(FARM_WORK_WORDS[w.key] || [])] }));
  const fertOpts = (lists.fertilizers || []).map((x) => ({ key: x.key, label: mrName(x.label), emoji: '🧪', words: [x.label, mrName(x.label)] }));
  const eventOpts = activeEvents.map((e) => ({ key: e.id, label: mrName(e.name), emoji: '🎉', words: [e.name, mrName(e.name)], event: e }));
  const itemList = f.category === 'event' ? eventItemsFor(lists, f.event ? f.event.type : null) : lists.expenseItems[f.category] || [];
  const itemOpts = [...itemList.map((i) => ({ key: i.key, label: mrName(i.label), emoji: itemEmoji(i.label), words: [i.label, mrName(i.label)], raw: i.label })), { key: '__other', label: L('Something else', 'दुसरे काही'), emoji: '➕', words: WORDS.other }];

  // first step still missing
  const step = useMemo(() => {
    if (!f.category) return 'type';
    if (f.category === 'farm' && f.lines && f.lines.length) {
      if (f.lines.some((l) => !l.crop)) return 'crop';
    } else if (f.category === 'farm') {
      if (!f.crop) return 'crop';
      if (!f.subType) return 'work';
      if (f.subType === 'fertilizer' && !f.itemName && fertOpts.length) return 'fert';
    } else if (f.category === 'event') {
      if (!f.event) return 'event';
      if (!f.itemName) return 'item';
    } else if (!f.itemName) return 'item';
    if (!(f.amount > 0) && !f.asPerBill) return 'amount';
    if (f.bill === undefined) return 'photo';
    return 'confirm';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f, fertOpts.length]);

  // a single crop / event is chosen by itself
  useEffect(() => {
    if (step === 'crop' && cropOpts.length === 1) setF((s) => (s.lines && s.lines.length ? { ...s, lines: s.lines.map((l) => (l.crop ? l : { ...l, crop: cropOpts[0].crop })) } : { ...s, crop: cropOpts[0].crop }));
    if (step === 'amount' && suggested > 0 && !f.pad) setF((s) => ({ ...s, pad: String(Math.round(suggested)) }));
    if (step === 'event' && eventOpts.length === 1) setF((s) => ({ ...s, event: eventOpts[0].event }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, cropOpts.length, eventOpts.length]);

  const typeLabel = f.category ? typeOpts.find((t) => t.key === f.category) : null;
  let hint2 = '';
  const question = {
    type: L('What is the expense for?', 'कोणता खर्च आहे?'),
    crop: L('Which crop?', 'कोणते पीक?'),
    work: L('What work?', 'कोणते काम?'),
    fert: L('Which fertilizer?', 'कोणते खत?'),
    event: L('Which event?', 'कोणत्या कार्यक्रमाचा?'),
    item: L('What did you buy or pay for?', 'काय घेतले किंवा कशाचे पैसे दिले?'),
    amount: L('How many rupees?', 'किती रुपये?'),
    photo: L('Do you have a photo of the bill?', 'बिलाचा फोटो आहे का?'),
    confirm: L('Is this right?', 'बरोबर आहे का?'),
  }[step];
  const hint = {
    type: L('You can say it all at once, e.g. "fertilizer 500 rupees"', 'एकदम सांगू शकता, उदा. "खताचे पाचशे रुपये"'),
    amount: L('Say "five hundred", press the numbers, or "as per bill"', 'बोला "पाचशे", आकडे दाबा, किंवा "बिलाप्रमाणे"'),
    crop: f.lines && f.lines.length ? L('For the items without a crop', 'ज्या वस्तूंना पीक सांगितले नाही त्यांच्यासाठी') : '',
    photo: L('If you have it, take a photo. If not, that is fine.', 'असेल तर फोटो काढा. नसेल तरी चालेल.'),
    item: f.category === 'event' ? L('e.g. sand, cement, tent, food', 'उदा. वाळू, सिमेंट, मंडप, जेवण') : '',
  }[step];
  if (step === 'type' && !f.category) hint2 = L('Farm: "4 bags DAP for onion Kholag and 2 bags urea for sugarcane"', 'शेती: "खोलग कांद्याला चार पोती डीएपी आणि उसाला दोन पोती युरिया"');

  // ---------- understanding a spoken answer ----------
  // returns the changes it understood (several steps at once when it can)
  const understand = (alts) => {
    const text = norm(alts.join(' '));
    const patch = {};
    let cat = f.category;
    // several farm items in one sentence: "4 bags DAP for onion Kholag and 2 bags urea for sugarcane"
    if (['type', 'crop', 'work', 'fert', 'item'].includes(step) && (!cat || cat === 'farm') && !(f.lines && f.lines.length)) {
      const lines = parseFarmLines(alts, { crops: cropsForParser, fertilizers: fertsForParser });
      if (lines.length) {
        const fertType = (lists.farmTypes || []).find((w) => w.key === 'fertilizer');
        const one = activeCrops.length === 1 ? activeCrops[0] : null;
        const n = spokenNumber(alts.map((a) => (/(रुपये|rupee|₹)/i.test(a) ? a.split(/रुपये|rupees?|₹/i)[0].split(/\s+/).slice(-3).join(' ') : '')));
        return {
          category: 'farm',
          subType: 'fertilizer',
          subTypeLabel: fertType ? fertType.label : 'Fertilizer',
          lines: lines.map((l) => ({ ...l, crop: l.crop ? activeCrops.find((c) => c.id === l.crop.id) : one })),
          ...(n && n > 0 ? { amount: n } : {}),
        };
      }
    }
    if (step === 'type' || !cat) {
      const work = Object.keys(FARM_WORK_WORDS).find((k) => has(text, FARM_WORK_WORDS[k]));
      const t = typeOpts.find((o) => has(text, o.words));
      cat = work ? 'farm' : t ? t.key : null;
      if (!cat) {
        const p = pickOption(alts, typeOpts);
        if (p) cat = p;
      }
      if (cat) patch.category = cat;
      if (work && workOpts.some((w) => w.key === work)) {
        patch.subType = work;
        patch.subTypeLabel = (lists.farmTypes.find((w) => w.key === work) || {}).label;
      }
      if (cat === 'home' || cat === 'personal') {
        const it = itemOptsFor(cat).find((o) => o.key !== '__other' && has(text, o.words));
        if (it) Object.assign(patch, { itemKey: it.key, itemName: it.raw });
      }
    }
    if (step === 'crop') {
      const k = pickOption(alts, cropOpts);
      if (k) {
        const c = cropOpts.find((o) => o.key === k).crop;
        if (f.lines && f.lines.length) patch.lines = f.lines.map((l) => (l.crop ? l : { ...l, crop: c }));
        else patch.crop = c;
      }
    }
    if (step === 'amount' && has(text, BILL_WORDS) && !spokenNumber(alts)) patch.asPerBill = true;
    if (step === 'work') {
      const k = Object.keys(FARM_WORK_WORDS).find((w) => has(text, FARM_WORK_WORDS[w])) || pickOption(alts, workOpts);
      if (k && workOpts.some((w) => w.key === k)) Object.assign(patch, { subType: k, subTypeLabel: (lists.farmTypes.find((w) => w.key === k) || {}).label });
    }
    if (step === 'fert') {
      const k = pickOption(alts, fertOpts);
      if (k) {
        const x = lists.fertilizers.find((y) => y.key === k);
        Object.assign(patch, { fertilizerId: k, itemName: x.label });
      } else if (freeText(alts)) patch.itemName = freeText(alts);
    }
    if (step === 'event') {
      const k = pickOption(alts, eventOpts);
      if (k) patch.event = eventOpts.find((o) => o.key === k).event;
    }
    if (step === 'item') {
      const k = pickOption(alts, itemOpts.filter((o) => o.key !== '__other'));
      if (k) {
        const o = itemOpts.find((x) => x.key === k);
        Object.assign(patch, { itemKey: k, itemName: o.raw });
      } else {
        // whatever they said becomes the name (numbers taken out)
        const name = (freeText(alts) || '').replace(/[\d₹,.]+|रुपये|रुपया|rupees?/gi, '').trim();
        if (name.length >= 2) patch.itemName = name;
      }
    }
    if (step === 'photo') {
      const yn = yesNo(alts);
      if (yn === false) patch.bill = null;
      if (yn === true || has(text, ['photo', 'फोटो', 'camera', 'कॅमेरा'])) patch.__camera = true;
    }
    // an amount anywhere in what they said
    if (['type', 'crop', 'work', 'fert', 'event', 'item', 'amount'].includes(step) && !patch.asPerBill) {
      const n = spokenNumber(alts);
      if (n && n > 0 && (step === 'amount' || /\d|शे|हजार|लाख|रुपये|rupee|hundred|thousand/.test(text))) patch.amount = n;
    }
    if (step === 'confirm') {
      const yn = yesNo(alts);
      if (yn === true) patch.__submit = true;
      if (yn === false) patch.__change = true;
    }
    return Object.keys(patch).length ? patch : null;
  };
  const itemOptsFor = (cat) => (lists.expenseItems[cat] || []).map((i) => ({ key: i.key, raw: i.label, words: [i.label, mrName(i.label)] }));

  const apply = (patch) => {
    const { __camera, __submit, __change, ...rest } = patch;
    if (Object.keys(rest).length) setF((s) => ({ ...s, ...rest }));
    if (__camera) takePhoto();
    if (__submit) submit();
    if (__change) say(L('Tap the line you want to change.', 'जी ओळ बदलायची आहे तिच्यावर टॅप करा.'), lang);
  };

  // ---------- the conversation for each step ----------
  const spokenQuestion = () => {
    const names = (o) => o.slice(0, 4).map((x) => x.label).join(', ');
    if (step === 'crop' && cropOpts.length > 1) return `${question} ${names(cropOpts)}`;
    if (step === 'event' && eventOpts.length > 1) return `${question} ${names(eventOpts)}`;
    if (step === 'work') return `${question} ${names(workOpts)}`;
    if (step === 'type') return `${question} ${L('Farm, home, event or personal', 'शेती, घर, कार्यक्रम की वैयक्तिक')}`;
    if (step === 'confirm') return `${summarySpoken()}. ${question}`;
    return question;
  };
  const converse = async () => {
    const my = ++turn.current;
    stopListening();
    setHeard('');
    if (!voiceOn || done) return setMode('idle');
    setMode('speaking');
    await say(spokenQuestion(), lang);
    for (let tries = 0; tries < 3; tries++) {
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
      await say(L('Sorry, I did not understand. Please say it again or tap a picture.', 'माफ करा, समजले नाही. पुन्हा सांगा किंवा चित्रावर टॅप करा.'), lang);
    }
    if (turn.current === my) setMode('idle');
  };
  useEffect(() => {
    if (step === 'crop' && cropOpts.length === 1) return undefined;
    if (step === 'event' && eventOpts.length === 1) return undefined;
    const t = setTimeout(converse, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, voiceOn, done]);
  useEffect(() => {
    micPermission().then((ok) => !ok && setVoiceOn(false));
    return () => {
      alive.current = false;
      turn.current++;
      stopListening();
      stopSpeaking();
    };
  }, []);

  const tap = (patch) => {
    turn.current++;
    stopListening();
    stopSpeaking();
    setMode('idle');
    setOther(false);
    apply(patch);
  };

  // ---------- photo / submit ----------
  const takePhoto = async () => {
    turn.current++;
    stopListening();
    stopSpeaking();
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return Alert.alert(L('Camera', 'कॅमेरा'), L('Allow the camera to take a photo of the bill.', 'बिलाचा फोटो काढण्यासाठी कॅमेऱ्याला परवानगी द्या.'));
      const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.6 });
      if (r.canceled) return;
      const a = r.assets[0];
      setF((s) => ({ ...s, bill: { uri: a.uri, name: a.fileName || `bill_${Date.now()}.jpg`, mimeType: a.mimeType || 'image/jpeg' } }));
    } catch (e) {
      Alert.alert(L('Camera', 'कॅमेरा'), e.message);
    }
  };
  const title = () => f.itemName || f.subTypeLabel || (typeLabel ? typeLabel.label : 'Expense');
  const summarySpoken = () =>
    f.lines && f.lines.length
      ? [
          typeLabel && typeLabel.label,
          ...f.lines.map((l) => `${lineText(l)}, ${l.crop ? `${mrName(l.crop.cropName)} ${placeName(l.crop.farmName)}` : ''}`),
          f.asPerBill ? L('amount as per bill', 'रक्कम बिलाप्रमाणे') : rupeesText(f.amount, lang),
        ]
          .filter(Boolean)
          .join('. ')
      : [typeLabel && typeLabel.label, f.crop && mrName(f.crop.cropName), f.subTypeLabel && mrName(f.subTypeLabel), f.event && mrName(f.event.name), f.itemName && f.itemName !== f.subTypeLabel ? mrName(f.itemName) : null, f.asPerBill ? L('amount as per bill', 'रक्कम बिलाप्रमाणे') : rupeesText(f.amount, lang)]
      .filter(Boolean)
      .join(', ');
  const submit = async () => {
    if (busy) return;
    turn.current++;
    stopListening();
    stopSpeaking();
    setBusy(true);
    try {
      const name0 = title();
      const multi = f.lines && f.lines.length ? f.lines : null;
      const lineItems = multi
        ? multi.map((l) => ({
            cropId: l.crop ? l.crop.id : null,
            cropName: l.crop ? l.crop.cropName : null,
            farmId: l.crop ? l.crop.farmId : null,
            farmName: l.crop ? `${l.crop.farmName} (${l.crop.farmCode})` : null,
            itemId: l.itemId || null,
            itemName: l.itemName,
            quantity: l.qty || null,
            unit: l.unit || '',
            rate: l.rate || null,
            amount: l.qty && l.rate ? Math.round(l.qty * l.rate * 100) / 100 : 0,
          }))
        : null;
      const amount = f.asPerBill ? 0 : Number(f.amount) || 0;
      const name = multi ? [...new Set(multi.map((l) => l.itemName))].join(', ') : name0;
      const crop = f.category === 'farm' ? f.crop : null;
      const line = {
        cropId: crop ? crop.id : null,
        cropName: crop ? crop.cropName : null,
        farmId: crop ? crop.farmId : null,
        farmName: crop ? `${crop.farmName} (${crop.farmCode})` : null,
        itemId: f.fertilizerId || null,
        itemName: name0,
        quantity: null,
        unit: '',
        rate: null,
        amount,
      };
      const isListItem = (f.category === 'home' || f.category === 'personal') && f.itemKey;
      const d = {
        category: f.category,
        subType: f.category === 'farm' ? f.subType : isListItem ? f.itemKey : null,
        subTypeLabel: f.category === 'farm' ? f.subTypeLabel : isListItem ? f.itemName : null,
        childId: null,
        childName: '',
        personId: null,
        personName: '',
        fertilizerId: f.subType === 'fertilizer' && !multi ? f.fertilizerId || null : null,
        fertilizerName: f.subType === 'fertilizer' ? (multi ? name : f.itemName || null) : null,
        title: name,
        description: '',
        event: f.category === 'event' ? f.event : null,
        crops: multi ? [...new Map(multi.filter((l) => l.crop).map((l) => [l.crop.id, l.crop])).values()] : crop ? [crop] : [],
        items: multi ? lineItems : f.category === 'farm' || f.category === 'event' ? [line] : [],
        amount,
        amountPending: !(amount > 0),
        expenseDate: todayISO(),
        vendor: null,
        forUser: null,
      };
      const ref = await createExpense(profile, d);
      if (f.bill) await uploadBill(ref.id, f.bill, profile).catch(() => Alert.alert(L('Bill photo', 'बिलाचा फोटो'), L('The expense was sent, but the photo did not upload. Open the expense to add it again.', 'खर्च पाठवला, पण फोटो अपलोड झाला नाही. खर्च उघडून पुन्हा जोडा.')));
      setDone(true);
      say(L('Done. Your expense was sent to the admin.', 'झाले. तुमचा खर्च ॲडमिनकडे पाठवला आहे.'), lang);
    } catch (e) {
      const msg = isDuplicateError(e) ? L('This expense was already sent today.', 'हा खर्च आज आधीच पाठवला आहे.') : e.message;
      say(msg, lang);
      Alert.alert(L('Not sent', 'पाठवला नाही'), msg);
    } finally {
      setBusy(false);
    }
  };

  // ---------- screen ----------
  const stepNo = Math.max(0, ['type', 'detail', 'item', 'amount', 'photo', 'confirm'].indexOf(['crop', 'work', 'event'].includes(step) ? 'detail' : step === 'fert' ? 'item' : step));
  const crumbs = [typeLabel && `${typeLabel.emoji} ${typeLabel.label}`, f.crop && mrName(f.crop.cropName), f.subTypeLabel && mrName(f.subTypeLabel), f.event && mrName(f.event.name), f.lines && f.lines.length ? f.lines.map((l) => mrName(l.itemName)).join(', ') : null, f.amount > 0 && step !== 'amount' ? `₹${f.amount}` : f.asPerBill ? L('as per bill', 'बिलाप्रमाणे') : null].filter(Boolean).join(' · ');

  const Bubble = () => (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', marginTop: 16 }}>
      <TouchableOpacity onPress={converse} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
        <Ionicons name="volume-high" size={22} color={G} />
      </TouchableOpacity>
      <View style={{ flex: 1, backgroundColor: '#fff', borderRadius: 20, borderTopLeftRadius: 4, padding: 13, elevation: 2 }}>
        <Text style={{ fontSize: 21, fontWeight: '800', color: '#1A1F1C' }}>{question}</Text>
        {hint ? <Text style={{ fontSize: 13, color: '#6B7570', marginTop: 3 }}>{hint}</Text> : null}
        {hint2 ? <Text style={{ fontSize: 13, color: '#6B7570', marginTop: 3 }}>{hint2}</Text> : null}
      </View>
    </View>
  );
  const Option = ({ o, onPress, selected }) => (
    <TouchableOpacity activeOpacity={0.85} onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: selected ? '#E8F5E9' : '#fff', borderWidth: 2, borderColor: selected ? G : '#E3E8E5', borderRadius: 20, padding: 12, marginBottom: 10 }}>
      <Text style={{ fontSize: 32, width: 48, textAlign: 'center' }}>{o.emoji}</Text>
      <Text style={{ flex: 1, fontSize: 19, fontWeight: '800', color: '#1A1F1C' }} numberOfLines={2}>{o.label}</Text>
      <Ionicons name={selected ? 'checkmark-circle' : 'chevron-forward'} size={24} color={selected ? G : '#9AA39F'} />
    </TouchableOpacity>
  );
  const Tiles = ({ opts, onPick }) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: 14 }}>
      {opts.map((o) => (
        <TouchableOpacity key={o.key} activeOpacity={0.85} onPress={() => onPick(o)} style={{ width: '48%', backgroundColor: o.bg || '#fff', borderRadius: 22, borderWidth: 2, borderColor: (o.color || '#9AA39F') + '33', alignItems: 'center', paddingVertical: 16, paddingHorizontal: 6, marginBottom: 12 }}>
          <Text style={{ fontSize: 42 }}>{o.emoji}</Text>
          <Text style={{ fontSize: 18, fontWeight: '800', color: o.color || '#1A1F1C', textAlign: 'center' }} numberOfLines={2}>{o.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );

  let body = null;
  if (done) {
    body = (
      <View style={{ alignItems: 'center', marginTop: 40 }}>
        <Text style={{ fontSize: 72 }}>🎉</Text>
        <Text style={{ fontSize: 26, fontWeight: '800', color: '#1A1F1C', marginTop: 8 }}>{L('Expense sent!', 'खर्च पाठवला!')}</Text>
        <Text style={{ fontSize: 15, color: '#6B7570', marginTop: 4, textAlign: 'center' }}>{L('The admin will approve it.', 'ॲडमिन मंजूर करतील.')}</Text>
        <View style={{ flexDirection: 'row', gap: 12, marginTop: 30 }}>
          <TouchableOpacity onPress={() => { setDone(false); setF({ category: null, bill: undefined, lines: null }); }} style={{ flex: 1, backgroundColor: G, borderRadius: 22, paddingVertical: 16, alignItems: 'center', flexDirection: 'row', justifyContent: 'center' }}>
            <Ionicons name="mic" size={22} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: 17, marginLeft: 6 }}>{L('Another', 'आणखी खर्च')}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => navigation.goBack()} style={{ flex: 1, backgroundColor: '#fff', borderWidth: 2, borderColor: '#E3E8E5', borderRadius: 22, paddingVertical: 16, alignItems: 'center', flexDirection: 'row', justifyContent: 'center' }}>
            <Ionicons name="home" size={22} color="#1A1F1C" />
            <Text style={{ color: '#1A1F1C', fontWeight: '800', fontSize: 17, marginLeft: 6 }}>{L('Home', 'होम')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  } else if (step === 'type') body = <Tiles opts={typeOpts} onPick={(o) => tap({ category: o.key })} />;
  else if (step === 'crop')
    body = cropOpts.length ? (
      <View style={{ marginTop: 14 }}>
        {f.lines && f.lines.length ? <Text style={{ fontSize: 15, color: '#1A1F1C', fontWeight: '700', marginBottom: 10 }}>🧪 {f.lines.filter((l) => !l.crop).map(lineText).join(', ')}</Text> : null}
        {cropOpts.map((o) => <Option key={o.key} o={o} onPress={() => tap(f.lines && f.lines.length ? { lines: f.lines.map((l) => (l.crop ? l : { ...l, crop: o.crop })) } : { crop: o.crop })} />)}
      </View>
    ) : (
      <Text style={{ marginTop: 20, color: '#6B7570', fontSize: 16 }}>{L('No crop is growing now. Ask the admin to add the crop.', 'सध्या कोणतेही पीक नाही. ॲडमिनला पीक जोडायला सांगा.')}</Text>
    );
  else if (step === 'work') body = <Tiles opts={workOpts} onPick={(o) => tap({ subType: o.key, subTypeLabel: (lists.farmTypes.find((w) => w.key === o.key) || {}).label })} />;
  else if (step === 'fert')
    body = (
      <View style={{ marginTop: 14 }}>
        {fertOpts.map((o) => <Option key={o.key} o={o} onPress={() => tap({ fertilizerId: o.key, itemName: (lists.fertilizers.find((x) => x.key === o.key) || {}).label })} />)}
        <Option o={{ emoji: '➕', label: L('Other fertilizer', 'दुसरे खत') }} onPress={() => tap({ itemName: L('Fertilizer', 'खत') })} />
      </View>
    );
  else if (step === 'event')
    body = eventOpts.length ? (
      <View style={{ marginTop: 14 }}>{eventOpts.map((o) => <Option key={o.key} o={o} onPress={() => tap({ event: o.event })} />)}</View>
    ) : (
      <Text style={{ marginTop: 20, color: '#6B7570', fontSize: 16 }}>{L('No event is open for you. Ask the admin to add you to the event.', 'तुमच्यासाठी कोणताही कार्यक्रम चालू नाही. ॲडमिनला तुम्हाला कार्यक्रमात जोडायला सांगा.')}</Text>
    );
  else if (step === 'item')
    body = other ? (
      <View style={{ marginTop: 16 }}>
        <TextInput value={otherText} onChangeText={setOtherText} placeholder={L('Type or say the name', 'नाव टाइप करा किंवा सांगा')} autoFocus style={{ backgroundColor: '#fff', borderRadius: 18, borderWidth: 2, borderColor: G, padding: 14, fontSize: 19 }} />
        <TouchableOpacity onPress={() => otherText.trim() && tap({ itemName: otherText.trim() })} style={{ backgroundColor: G, borderRadius: 20, paddingVertical: 14, alignItems: 'center', marginTop: 12 }}>
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 18 }}>{L('Next', 'पुढे')} ›</Text>
        </TouchableOpacity>
      </View>
    ) : (
      <Tiles opts={itemOpts} onPick={(o) => (o.key === '__other' ? (turn.current++, stopListening(), stopSpeaking(), setOther(true)) : tap({ itemKey: o.key, itemName: o.raw }))} />
    );
  else if (step === 'amount')
    body = (
      <View>
        <AmountPad lang={lang} L={L} value={f.pad || ''} setValue={(v) => setF((s) => ({ ...s, pad: v }))} onDone={(n) => tap({ amount: n, asPerBill: false })} />
        {suggested > 0 ? <Text style={{ textAlign: 'center', color: '#6B7570', fontSize: 12, marginTop: 4 }}>{L('Filled from the usual rates — change it if the bill is different', 'नेहमीच्या दरानुसार भरले — बिल वेगळे असल्यास बदला')}</Text> : null}
        <TouchableOpacity onPress={() => tap({ asPerBill: true, amount: null })} style={{ marginTop: 10, backgroundColor: '#fff', borderWidth: 2, borderColor: '#E3E8E5', borderRadius: 20, paddingVertical: 14, alignItems: 'center' }}>
          <Text style={{ fontSize: 17, fontWeight: '800', color: '#6B7570' }}>🧾 {L("Don't know — as per bill", 'माहीत नाही — बिलाप्रमाणे')}</Text>
        </TouchableOpacity>
      </View>
    );
  else if (step === 'photo')
    body = (
      <View style={{ marginTop: 18 }}>
        <TouchableOpacity activeOpacity={0.85} onPress={takePhoto} style={{ backgroundColor: '#2D6CDF', borderRadius: 26, paddingVertical: 26, alignItems: 'center' }}>
          <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: '#ffffff30', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="camera" size={42} color="#fff" />
          </View>
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 22, marginTop: 10 }}>📷 {L('Take photo', 'फोटो काढा')}</Text>
        </TouchableOpacity>
        <TouchableOpacity activeOpacity={0.85} onPress={() => tap({ bill: null })} style={{ marginTop: 12, backgroundColor: '#fff', borderWidth: 2, borderColor: '#E3E8E5', borderRadius: 22, paddingVertical: 16, alignItems: 'center' }}>
          <Text style={{ fontSize: 19, fontWeight: '800', color: '#6B7570' }}>🙅 {L('No bill, go on', 'बिल नाही, पुढे चला')}</Text>
        </TouchableOpacity>
      </View>
    );
  else if (step === 'confirm') {
    const rows = [
      [typeLabel.emoji, L('Type', 'प्रकार'), typeLabel.label, { category: null, crop: null, subType: null, subTypeLabel: null, event: null, itemName: null, itemKey: null, fertilizerId: null, lines: null }],
      f.crop && [cropEmoji(f.crop.cropName), L('Crop', 'पीक'), `${mrName(f.crop.cropName)} · ${placeName(f.crop.farmName)}`, { crop: null }],
      ...(f.lines || []).map((l, i) => [cropEmoji(l.crop ? l.crop.cropName : ''), `${i + 1}.`, `${lineText(l)}\n→ ${l.crop ? `${mrName(l.crop.cropName)} · ${placeName(l.crop.farmName)}` : '—'}`, { lines: f.lines.map((x, j) => (j === i ? { ...x, crop: null } : x)) }]),
      f.subTypeLabel && f.category === 'farm' && !(f.lines && f.lines.length) && [FARM_WORK_EMOJI[f.subType] || '🌾', L('Work', 'काम'), mrName(f.subTypeLabel), { subType: null, subTypeLabel: null, itemName: null, fertilizerId: null }],
      f.event && ['🎉', L('Event', 'कार्यक्रम'), mrName(f.event.name), { event: null, itemName: null }],
      f.itemName && f.itemName !== f.subTypeLabel && [itemEmoji(f.itemName), L('What', 'काय'), mrName(f.itemName), { itemName: null, itemKey: null, fertilizerId: null }],
      ['💰', L('Amount', 'रक्कम'), f.asPerBill ? L('As per bill', 'बिलाप्रमाणे') : `₹${f.amount}`, { amount: null, asPerBill: false, pad: '' }],
      ['📅', L('Day', 'दिवस'), L('Today', 'आज'), null],
      ['📷', L('Bill', 'बिल'), f.bill ? L('Photo added ✓', 'फोटो जोडला ✓') : L('No photo', 'फोटो नाही'), { bill: undefined }],
    ].filter(Boolean);
    body = (
      <View>
        <View style={{ backgroundColor: '#fff', borderRadius: 24, paddingHorizontal: 14, marginTop: 14, elevation: 2 }}>
          {rows.map(([e, l, v, clear], i) => (
            <TouchableOpacity key={l} disabled={!clear} onPress={() => tap(clear)} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderTopWidth: i ? 1 : 0, borderTopColor: '#EEF1EF' }}>
              <Text style={{ fontSize: 26, width: 40, textAlign: 'center' }}>{e}</Text>
              <Text style={{ fontSize: 13, color: '#6B7570', width: 64 }}>{l}</Text>
              <Text style={{ flex: 1, fontSize: 17, fontWeight: '800', color: '#1A1F1C' }}>{v}</Text>
              {clear ? <Ionicons name="create-outline" size={18} color="#9AA39F" /> : null}
            </TouchableOpacity>
          ))}
        </View>
        <Text style={{ color: '#6B7570', fontSize: 12, textAlign: 'center', marginTop: 6 }}>{L('Tap a line to change it', 'बदलण्यासाठी ओळीवर टॅप करा')}</Text>
        <View style={{ flexDirection: 'row', gap: 12, marginTop: 18 }}>
          <TouchableOpacity onPress={() => tap({ category: null, crop: null, subType: null, subTypeLabel: null, event: null, itemName: null, itemKey: null, fertilizerId: null, amount: null, asPerBill: false, lines: null, pad: '', bill: undefined })} style={{ flex: 1, backgroundColor: '#fff', borderWidth: 3, borderColor: '#E53935', borderRadius: 24, paddingVertical: 14, alignItems: 'center' }}>
            <Text style={{ fontSize: 32 }}>✖️</Text>
            <Text style={{ fontSize: 17, fontWeight: '800', color: '#E53935' }}>{L('No, start again', 'नाही, पुन्हा')}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={submit} disabled={busy} style={{ flex: 1.4, backgroundColor: G, borderRadius: 24, paddingVertical: 14, alignItems: 'center' }}>
            {busy ? <ActivityIndicator color="#fff" style={{ height: 38 }} /> : <Text style={{ fontSize: 32 }}>✅</Text>}
            <Text style={{ fontSize: 19, fontWeight: '800', color: '#fff' }}>{L('Yes, send', 'हो, पाठवा')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#F2F6F4' }}>
      <View style={{ backgroundColor: G, paddingTop: insets.top + 10, paddingHorizontal: 18, paddingBottom: 16, borderBottomLeftRadius: 28, borderBottomRightRadius: 28 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#ffffff26', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close" size={22} color="#fff" />
          </TouchableOpacity>
          <Text style={{ flex: 1, color: '#fff', fontSize: 16, fontWeight: '800', marginHorizontal: 10 }} numberOfLines={1}>{crumbs || L('Tell your expense', 'खर्च सांगा')}</Text>
          <TouchableOpacity
            onPress={() => {
              if (voiceOn) {
                turn.current++;
                stopListening();
                stopSpeaking();
                setMode('idle');
              }
              setVoiceOn(!voiceOn);
            }}
            style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#ffffff26', alignItems: 'center', justifyContent: 'center' }}
          >
            <Ionicons name={voiceOn ? 'volume-high' : 'volume-mute'} size={20} color="#fff" />
          </TouchableOpacity>
        </View>
        {!done ? (
          <View style={{ flexDirection: 'row', justifyContent: 'center', marginTop: 10 }}>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <View key={i} style={{ width: i === stepNo ? 22 : 8, height: 8, borderRadius: 4, marginHorizontal: 3, backgroundColor: i <= stepNo ? '#fff' : '#ffffff55' }} />
            ))}
          </View>
        ) : null}
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 130 }} keyboardShouldPersistTaps="handled">
        {!done ? <Bubble /> : null}
        {body}
      </ScrollView>
      {!done ? (
        <View style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 14, backgroundColor: '#fff', borderRadius: 26, padding: 12, flexDirection: 'row', alignItems: 'center', elevation: 8 }}>
          <TouchableOpacity
            onPress={() => {
              if (!voiceOn) setVoiceOn(true);
              else converse();
            }}
            style={{ width: 62, height: 62, borderRadius: 31, backgroundColor: mode === 'listening' ? '#E53935' : DK, alignItems: 'center', justifyContent: 'center' }}
          >
            <Ionicons name="mic" size={30} color="#fff" />
          </TouchableOpacity>
          <Text style={{ flex: 1, marginLeft: 12, fontSize: 15, color: '#1A1F1C', fontWeight: mode === 'listening' ? '800' : '400' }} numberOfLines={2}>
            {mode === 'listening'
              ? heard
                ? `${L('Heard', 'ऐकले')}: "${heard}"`
                : L('Listening… speak now', 'ऐकत आहे… बोला')
              : mode === 'speaking'
              ? L('Speaking…', 'बोलत आहे…')
              : !voiceOn
              ? L('Voice is off. Tap the microphone to speak.', 'आवाज बंद आहे. बोलण्यासाठी माइकवर टॅप करा.')
              : L('Tap the microphone to speak', 'बोलण्यासाठी माइकवर टॅप करा')}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

// big number pad; the amount is shown large with Marathi digits
function AmountPad({ lang, L, value, setValue, onDone }) {
  const n = Number(value) || 0;
  const press = (k) => {
    if (k === 'del') return setValue(value.slice(0, -1));
    if (k === 'ok') return n > 0 && onDone(n);
    if (value.length >= 8) return;
    setValue((value + k).replace(/^0+/, ''));
  };
  const add = (x) => setValue(String(n + x));
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok'];
  const shown = n ? n.toLocaleString('en-IN') : '0';
  return (
    <View>
      <View style={{ backgroundColor: '#fff', borderRadius: 24, padding: 16, alignItems: 'center', marginTop: 14, elevation: 2 }}>
        <Text style={{ fontSize: 44, fontWeight: '800', color: G }}>₹ {lang === 'mr' ? mrDigits(shown) : shown}</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
          {[100, 500, 1000].map((x) => (
            <TouchableOpacity key={x} onPress={() => add(x)} style={{ backgroundColor: '#F1F5F2', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6 }}>
              <Text style={{ fontWeight: '800', fontSize: 14 }}>+{x.toLocaleString('en-IN')}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: 14 }}>
        {keys.map((k) => (
          <TouchableOpacity key={k} onPress={() => press(k)} activeOpacity={0.7} style={{ width: '31.5%', height: 60, borderRadius: 18, marginBottom: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: k === 'ok' ? (n > 0 ? G : '#B9C4BE') : '#fff', elevation: k === 'ok' ? 0 : 1 }}>
            {k === 'del' ? <Ionicons name="backspace-outline" size={26} color="#1A1F1C" /> : k === 'ok' ? <Ionicons name="checkmark" size={30} color="#fff" /> : <Text style={{ fontSize: 26, fontWeight: '800', color: '#1A1F1C' }}>{k}</Text>}
          </TouchableOpacity>
        ))}
      </View>
      <Text style={{ textAlign: 'center', color: '#6B7570', fontSize: 12 }}>{L('Press ✓ when the amount is right', 'रक्कम बरोबर असल्यास ✓ दाबा')}</Text>
    </View>
  );
}
