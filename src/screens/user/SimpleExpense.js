// Simple expense for users: one question per screen, a picture on every answer.
// Voice runs only when the user chose it (the big microphone, or the mic button on this screen).
// Each type asks what the normal form asks: fertilizer → bags (default rate), labour → name, work, days, rate/day,
// insecticide → pumps × ml, event → event, item, quantity, rate; home / personal → what, items, amount.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, TouchableOpacity, ScrollView, Alert, ActivityIndicator } from 'react-native';
import { Text, TextInput } from '../../i18n/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { useAuth } from '../../context/AuthContext';
import { useCrops, useEvents } from '../../hooks';
import { useTypeLists, itemConfig } from '../../components/ExpenseTypeFields';
import { createExpense, uploadBill, isDuplicateError } from '../../services/db';
import { say, stopSpeaking, listenOnce, stopListening, micPermission, rupeesText } from '../../services/voice';
import { pickOption, spokenNumber, freeText, yesNo, isStop, norm } from '../../voice/parse';
import { parseFarmLines } from '../../voice/farmLines';
import { getLang, trText, mrDigits, latinToDev } from '../../i18n';
import { todayISO } from '../../utils/format';
import { flattenItems, autoTitle, lineAmount, pumpsMl } from '../../utils/lineItems';
import { TYPES, FARM_WORK_EMOJI, FARM_WORK_WORDS, cropEmoji, itemEmoji } from './simpleShared';

const G = '#1B7F5A';
const DK = '#0E5E43';
const r2 = (x) => Math.round(x * 100) / 100;
const mrName = (s) => trText(String(s || ''));
const placeName = (s) => {
  const t = trText(String(s || ''));
  return getLang() === 'mr' && t === s && /[A-Za-z]/.test(s || '') ? latinToDev(s) : t;
};
const UNIT_MR = { Bag: 'पोती', Kg: 'किलो', Litre: 'लिटर', Ton: 'टन', days: 'दिवस', Nos: 'नग', Brass: 'ब्रास', Trip: 'फेरी' };
const BILL_WORDS = ['as per bill', 'dont know', "don't know", 'later', 'बिलाप्रमाणे', 'बिल प्रमाणे', 'बिलानुसार', 'माहीत नाही', 'माहिती नाही', 'नंतर'];
const has = (text, words) => words.some((w) => text.includes(norm(w)));
const OTHER_WORDS = ['other', 'something else', 'इतर', 'दुसरे', 'दुसरं', 'दुसरा', 'वेगळे'];
// event / home items people often count in bags, trips…
const guessUnit = (name) => (/cement|सिमेंट|fertil|खत|dap|urea|युरिया|डीएपी/i.test(name || '') ? 'Bag' : /sand|वाळू|stone|खडी|murum|मुरूम/i.test(name || '') ? 'Brass' : '');

export default function SimpleExpense({ navigation, route }) {
  const { profile } = useAuth();
  const insets = useSafeAreaInsets();
  const lang = getLang();
  const L = (en, mr) => (lang === 'mr' ? mr : en);
  const U = (u) => (lang === 'mr' ? UNIT_MR[u] || u : u);
  const lists = useTypeLists();
  const crops = useCrops();
  const events = useEvents(profile);

  const blank = { category: route.params?.category || null, lines: [], draft: null, more: false, bill: undefined };
  const [f, setF] = useState(blank);
  const [voiceOn, setVoiceOn] = useState(!!route.params?.voice);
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

  // ---------- choices ----------
  const activeCrops = (crops || []).filter((c) => c.status === 'active');
  const activeEvents = (events || []).filter((e) => e.status === 'active');
  const typeOpts = TYPES.map((t) => ({ key: t.key, label: L(t.en, t.mr), emoji: t.emoji, color: t.color, bg: t.bg, words: [t.en, t.mr, ...t.words] }));
  const cropOpts = activeCrops.map((c) => ({ key: c.id, label: `${mrName(c.cropName)} · ${placeName(c.farmName)}`, emoji: cropEmoji(c.cropName), words: [c.cropName, mrName(c.cropName), c.farmName, placeName(c.farmName), `${c.cropName} ${c.farmName}`], crop: c }));
  const cropsForParser = activeCrops.map((c) => ({ ...c, words: { crop: [c.cropName, mrName(c.cropName)], farm: [c.farmName, placeName(c.farmName)] } }));
  const workOpts = (lists.farmTypes || []).map((w) => ({ key: w.key, label: mrName(w.label), emoji: FARM_WORK_EMOJI[w.key] || '🌾', words: [w.label, mrName(w.label), ...(FARM_WORK_WORDS[w.key] || [])] }));
  const eventOpts = activeEvents.map((e) => ({ key: e.id, label: mrName(e.name), emoji: '🎉', words: [e.name, mrName(e.name)], event: e }));
  const whatList = f.category === 'home' || f.category === 'personal' ? lists.expenseItems[f.category] || [] : [];
  const whatOpts = whatList.map((i) => ({ key: i.key, label: mrName(i.label), emoji: itemEmoji(i.label), words: [i.label, mrName(i.label)], raw: i }));

  // how the details are entered (same as the form)
  const cfg = f.category ? itemConfig(f.category, f.category === 'farm' ? f.subType : f.subType || null, lists, { eventType: f.event ? f.event.type : null }) : { mode: 'item', options: [] };
  const lineMode = f.category === 'other' ? 'free' : cfg.mode; // item | labour | pumps | goods | goodsQty | text | amount | free (Other)
  const pickOpts = (cfg.options || []).map((o) => ({ key: o.key, label: mrName(o.label), emoji: f.subType === 'fertilizer' ? '🧪' : f.subType === 'insecticide' ? '🐛' : itemEmoji(o.label), words: [o.label, mrName(o.label)], raw: o }));
  const total = r2((f.lines || []).reduce((t, l) => t + lineAmount(l), 0));
  const effAmount = f.asPerBill ? 0 : f.amount > 0 ? Number(f.amount) : total;

  // first step still missing
  const step = useMemo(() => {
    if (!f.category) return 'type';
    if (f.category === 'farm') {
      if (f.lines.length && f.lines.some((l) => !l.crop) && !f.crop) return 'crop';
      if (!f.lines.length && !f.crop) return 'crop';
      if (!f.subType) return 'work';
    } else if (f.category === 'event') {
      if (!f.event) return 'event';
    } else if (f.category === 'other') {
      if (!f.freeDone) return 'free';
      if (f.userPaid === undefined) return f.paidAsk ? (f.paidMode && !(effAmount > 0) ? 'paidAmt' : 'paidHow') : 'paid';
      if (f.bill === undefined) return 'photo';
      return 'confirm';
    } else if (whatOpts.length && !f.subType && !f.whatOther) return 'what';
    if (lineMode === 'text' && !f.textDone) return 'text';
    if (['item', 'labour', 'pumps', 'goods', 'goodsQty'].includes(lineMode)) {
      if (f.draft) return lineMode === 'labour' ? 'labour' : lineMode === 'pumps' ? 'pumps' : 'qty';
      if (!f.lines.length || f.adding) return lineMode === 'item' || lineMode === 'pumps' ? 'pick' : lineMode === 'labour' ? 'labour' : 'qty';
      if (!f.more) return 'more';
    }
    if ((!(f.amount > 0) && !f.asPerBill && !(total > 0)) || f.forceAmount) return 'amount';
    // did the user already pay it from their own pocket?
    if (f.userPaid === undefined) return f.paidAsk ? (f.paidMode && !(effAmount > 0) ? 'paidAmt' : 'paidHow') : 'paid';
    if (f.bill === undefined) return 'photo';
    return 'confirm';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f, lineMode, whatOpts.length, total, effAmount]);

  // a single crop / event is chosen by itself; labour / goods start with an empty line; the total fills the amount
  useEffect(() => {
    if (step === 'crop' && cropOpts.length === 1) setF((s) => ({ ...s, crop: cropOpts[0].crop }));
    if (step === 'event' && eventOpts.length === 1) setF((s) => ({ ...s, event: eventOpts[0].event }));
    if ((step === 'labour' || (step === 'qty' && lineMode !== 'item')) && !f.draft) setF((s) => ({ ...s, draft: newLine(s) }));
    if (step === 'amount' && total > 0 && !f.pad) setF((s) => ({ ...s, pad: String(total) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, cropOpts.length, eventOpts.length]);

  function newLine(s, o) {
    const first = !s.lines.length;
    if (lineMode === 'labour') return { itemName: '', workId: null, workName: '', qty: '1', unit: 'days', rate: '', amount: '' };
    if (lineMode === 'pumps') return { itemId: o ? o.key : null, itemName: o ? o.label : '', pumps: '1', mlPerPump: '', amount: '' };
    if (lineMode === 'goods' || lineMode === 'goodsQty') return { itemName: first && f.subTypeLabel ? f.subTypeLabel : '', qty: '1', unit: '', rate: '', amount: '' };
    return { itemId: o ? o.key : null, itemName: o ? o.label : '', qty: '1', unit: (o && o.unit) || guessUnit(o && o.label) || (f.subType === 'fertilizer' ? 'Bag' : ''), rate: o && o.defaultRate ? String(o.defaultRate) : '', amount: '' };
  }
  const saveDraft = (d) =>
    setF((s) => {
      const line = { ...d, crop: d.crop || s.crop || null };
      return { ...s, lines: [...s.lines, line], draft: null, adding: false, fi: 0 };
    });
  // forms are asked one box at a time by voice
  const works = lists.workTypes || [];
  const fieldsOf = (st) =>
    st === 'free' ? ['name', 'qty', 'know', 'amt'] : st === 'qty' ? (lineMode !== 'item' || (f.draft && f.draft.custom) ? ['name', 'qty', 'rate'] : ['qty', 'rate']) : st === 'labour' ? (works.length ? ['name', 'work', 'days', 'rate'] : ['name', 'days', 'rate']) : st === 'pumps' ? ['pumps', 'ml'] : [];
  const field = fieldsOf(step)[f.fi || 0] || null;
  const unitWord = f.draft && f.draft.unit ? U(f.draft.unit) : '';
  const fieldQ = {
    free: { name: L('What is the expense for?', 'कशासाठी खर्च?'), qty: L('How much? e.g. 2 pieces', 'किती? उदा. दोन नग'), know: L('Do you know the amount?', 'रक्कम माहीत आहे का?'), amt: L('How many rupees?', 'किती रुपये?') },
    qty: { name: L('What did you buy?', 'काय घेतले?'), qty: unitWord ? L(`How many ${f.draft.unit}?`, `किती ${unitWord}?`) : L('How many?', 'किती?'), rate: unitWord ? L(`Rate per ${f.draft.unit}? Say "don't know" to skip`, `एका ${unitWord}चा दर किती? माहीत नसल्यास "माहीत नाही" म्हणा`) : L('What is the rate?', 'दर किती?') },
    labour: { name: L("Labourer's name?", 'मजुराचे नाव?'), work: L('What work?', 'कोणते काम केले?'), days: L('How many days?', 'किती दिवस?'), rate: L('Rate per day?', 'रोजचा दर किती?') },
    pumps: { pumps: L('How many pumps?', 'किती पंप?'), ml: L('How many ml per pump?', 'एका पंपाला किती ml?') },
  }[step];
  const fieldQuestion = fieldQ && field ? fieldQ[field] : null;

  const typeLabel = f.category ? typeOpts.find((t) => t.key === f.category) : null;
  const word = lineMode === 'labour' ? L('labourer', 'मजूर') : f.subType === 'fertilizer' ? L('fertilizer', 'खत') : L('item', 'वस्तू');
  const question = {
    type: L('What is the expense for?', 'कोणता खर्च आहे?'),
    crop: L('Which crop?', 'कोणते पीक?'),
    work: L('What work?', 'कोणते काम?'),
    event: L('Which event?', 'कोणत्या कार्यक्रमाचा?'),
    what: L('What is it for?', 'कशासाठी खर्च?'),
    free: L('What is the expense?', 'कोणता खर्च?'),
    pick: f.subType === 'fertilizer' ? L('Which fertilizer?', 'कोणते खत?') : f.subType === 'insecticide' ? L('Which spray medicine?', 'कोणते औषध?') : L('What did you buy?', 'काय घेतले?'),
    qty: L('How many, and the rate?', 'किती आणि दर किती?'),
    labour: L("Labourer's name, days and rate per day", 'मजुराचे नाव, किती दिवस आणि रोजचा दर'),
    pumps: L('How many pumps, and ml per pump?', 'किती पंप आणि एका पंपाला किती ml?'),
    more: L(`Add another ${word}?`, `आणखी ${word} आहे का?`),
    text: L('Write or say what it is for', 'कशासाठी ते लिहा किंवा सांगा'),
    amount: L('How many rupees in total?', 'एकूण किती रुपये?'),
    paid: L('Have you already paid this yourself?', 'हे पैसे तुम्ही आधीच दिले आहेत का?'),
    paidHow: L('How did you pay?', 'कसे दिले?'),
    paidAmt: L('How much did you pay?', 'तुम्ही किती रुपये दिले?'),
    photo: L('Do you have a photo of the bill?', 'बिलाचा फोटो आहे का?'),
    confirm: L('Is this right?', 'बरोबर आहे का?'),
  }[step];
  const hint = {
    type: L('Farm example: "4 bags DAP for onion and 2 bags urea for sugarcane"', 'शेती उदा: "कांद्याला चार पोती डीएपी आणि उसाला दोन पोती युरिया"'),
    amount: L('Filled from the rates — change it if the bill is different', 'दरानुसार भरले — बिल वेगळे असल्यास बदला'),
    labour: L('e.g. "Ramesh, 5 days, 400"', 'उदा. "रमेश, पाच दिवस, चारशे"'),
    photo: L('If you have it, take a photo. If not, that is fine.', 'असेल तर फोटो काढा. नसेल तरी चालेल.'),
    paid: L('If you paid from your own money, the admin will pay you back.', 'स्वतःच्या पैशातून दिले असल्यास ॲडमिन तुम्हाला परत देतील.'),
  }[step];

  // ---------- understanding speech ----------
  const understand = (alts) => {
    const text = norm(alts.join(' '));
    const n = spokenNumber(alts);
    if (step === 'type') {
      // several farm items in one sentence
      const multi = parseFarmLines(alts, { crops: cropsForParser, fertilizers: (lists.fertilizers || []).map((x) => ({ ...x, mr: mrName(x.label) })) });
      if (multi.length) {
        const ft = (lists.farmTypes || []).find((w) => w.key === 'fertilizer');
        const one = activeCrops.length === 1 ? activeCrops[0] : null;
        return {
          category: 'farm',
          subType: 'fertilizer',
          subTypeLabel: ft ? ft.label : 'Fertilizer',
          more: true,
          lines: multi.map((l) => ({ itemId: l.itemId, itemName: l.itemName, qty: String(l.qty || 1), unit: l.unit || 'Bag', rate: l.rate ? String(l.rate) : '', amount: '', crop: l.crop ? activeCrops.find((c) => c.id === l.crop.id) : one })),
        };
      }
      const work = Object.keys(FARM_WORK_WORDS).find((k) => has(text, FARM_WORK_WORDS[k]));
      const t = typeOpts.find((o) => has(text, o.words));
      const cat = work ? 'farm' : t ? t.key : pickOption(alts, typeOpts);
      if (!cat) return null;
      const p = { category: cat };
      if (work) Object.assign(p, { subType: work, subTypeLabel: (lists.farmTypes.find((w) => w.key === work) || {}).label });
      return p;
    }
    if (step === 'crop') {
      const k = pickOption(alts, cropOpts);
      return k ? { crop: cropOpts.find((o) => o.key === k).crop } : null;
    }
    if (step === 'work') {
      const k = Object.keys(FARM_WORK_WORDS).find((w) => has(text, FARM_WORK_WORDS[w])) || pickOption(alts, workOpts);
      return k && workOpts.some((w) => w.key === k) ? { subType: k, subTypeLabel: (lists.farmTypes.find((w) => w.key === k) || {}).label } : null;
    }
    if (step === 'event') {
      const k = pickOption(alts, eventOpts);
      return k ? { event: eventOpts.find((o) => o.key === k).event } : null;
    }
    if (step === 'what') {
      if (has(text, OTHER_WORDS)) return { whatOther: true };
      const k = pickOption(alts, whatOpts);
      return k ? { subType: k, subTypeLabel: whatOpts.find((o) => o.key === k).raw.label } : null;
    }
    if (step === 'pick') {
      if (has(text, OTHER_WORDS)) return { draft: { ...newLine(f, null), itemName: '', custom: true }, fi: 0 };
      const k = pickOption(alts, pickOpts);
      const o = k ? pickOpts.find((x) => x.key === k).raw : null;
      const name = o ? null : (freeText(alts) || '').replace(/[\d₹,.]+/g, '').trim();
      if (!o && !(name && name.length >= 2)) return null;
      const d = newLine(f, o || { key: null, label: name });
      if (n && n > 0 && n < 10000) d.qty = String(n);
      // the quantity was said too: ask the next box
      return { draft: d, fi: n && n > 0 && n < 10000 && lineMode === 'item' ? 1 : 0 };
    }
    const fi = f.fi || 0;
    const nextOrSave = (d) => (fi + 1 >= fieldsOf(step).length ? { __save: d } : { __draft: d, fi: fi + 1 });
    const words = (freeText(alts) || '').replace(/[\d₹,.]+|रुपये|रुपया|rupees?/gi, '').trim();
    if (step === 'qty' && f.draft) {
      if (field === 'name') return words ? { __draft: { itemName: words }, fi: fi + 1 } : null;
      if (field === 'qty') {
        if (!n) return null;
        const d = { ...f.draft, qty: String(n) };
        return Number(d.rate) > 0 ? { __save: d } : { __draft: { qty: String(n) }, fi: fi + 1 };
      }
      if (field === 'rate') {
        if (n) return { __save: { ...f.draft, rate: String(n) } };
        if (has(text, BILL_WORDS) || yesNo(alts) === false) return { __save: f.draft };
        return null;
      }
    }
    if (step === 'pumps' && f.draft) {
      if (!n) return null;
      return field === 'pumps' ? nextOrSave({ ...f.draft, pumps: String(n) }) : { __save: { ...f.draft, mlPerPump: String(n) } };
    }
    if (step === 'labour' && f.draft && field !== 'name') {
      if (field === 'work') {
        const k = pickOption(alts, works.map((w) => ({ key: w.key, label: w.label, words: [w.label, mrName(w.label)] })));
        const w = k ? works.find((x) => x.key === k) : null;
        return { __draft: w ? { workId: w.key, workName: w.label } : {}, fi: fi + 1 };
      }
      if (!n) return null;
      if (field === 'days') return { __draft: { qty: String(n) }, fi: fi + 1 };
      if (field === 'rate') return { __save: { ...f.draft, rate: String(n) } };
    }
    if (step === 'labour' && f.draft) {
      // "Ramesh 5 days 400"
      const a = alts[0] || '';
      const parts = norm(a).split(/\s*(?:दिवस|days?|दिवसांचे|दिवसाचे)\s*/);
      const days = spokenNumber([parts[0] || '']);
      const rate = parts.length > 1 ? spokenNumber([parts.slice(1).join(' ')]) : null;
      const name = (parts[0] || '')
        .split(' ')
        .filter((w) => w && !spokenNumber([w]))
        .join(' ')
        .trim();
      if (!name && !days) return null;
      const d = { ...f.draft, itemName: name || f.draft.itemName, ...(days ? { qty: String(days) } : {}), ...(rate ? { rate: String(rate) } : {}) };
      if (d.itemName && days && Number(d.rate) > 0) return { __save: d };
      // just the name: ask the next box
      return { __draft: d, fi: days ? fieldsOf('labour').indexOf('rate') : fi + 1 };
    }
    if (step === 'more') {
      if (n && n > 0 && yesNo(alts) == null) return { more: true, amount: n, asPerBill: false, forceAmount: false };
      const yn = yesNo(alts);
      if (yn === true) return { adding: true };
      if (yn === false) return { more: true };
      return null;
    }
    if (step === 'free') {
      const t = (freeText(alts) || '').trim();
      if (field === 'name') return t ? { freeName: t, fi: 1 } : null;
      if (field === 'qty') return t ? { freeQty: t, fi: 2 } : null;
      if (field === 'know') {
        const yn = yesNo(alts);
        if (n) return { freeAmount: String(n), freeDone: true, amount: n, asPerBill: false, fi: 0 };
        if (yn === true) return { fi: 3 };
        if (yn === false || has(text, BILL_WORDS)) return { freeDone: true, amount: null, asPerBill: true, fi: 0 };
        return null;
      }
      if (field === 'amt') {
        if (n) return { freeAmount: String(n), freeDone: true, amount: n, asPerBill: false, fi: 0 };
        if (has(text, BILL_WORDS)) return { freeDone: true, amount: null, asPerBill: true, fi: 0 };
        return null;
      }
    }
    if (step === 'text') {
      const t = freeText(alts);
      return t ? { desc: t, textDone: true } : null;
    }
    if (step === 'amount') {
      if (has(text, BILL_WORDS) && !n) return { asPerBill: true, forceAmount: false };
      return n && n > 0 ? { amount: n, asPerBill: false, forceAmount: false } : null;
    }
    if (step === 'paid') {
      const yn = yesNo(alts);
      if (yn === true) return { paidAsk: true };
      if (yn === false) return { userPaid: null };
      return null;
    }
    if (step === 'paidHow') {
      const mode = has(text, ['upi', 'phonepe', 'phone pe', 'gpay', 'google pay', 'paytm', 'फोनपे', 'फोन पे', 'गुगल पे', 'यूपीआय', 'युपीआय', 'ऑनलाइन', 'online']) ? 'UPI' : has(text, ['bank', 'बँक', 'transfer', 'ट्रान्सफर', 'neft']) ? 'Bank Transfer' : has(text, ['cash', 'रोख', 'कॅश', 'हातात', 'नगद']) ? 'Cash' : null;
      if (!mode) return null;
      const amt = n && n > 0 ? n : effAmount;
      return amt > 0 ? { userPaid: { amount: amt, mode } } : { paidMode: mode };
    }
    if (step === 'paidAmt') return n && n > 0 ? { userPaid: { amount: n, mode: f.paidMode } } : null;
    if (step === 'photo') {
      const yn = yesNo(alts);
      if (yn === false) return { bill: null };
      if (yn === true || has(text, ['photo', 'फोटो', 'camera', 'कॅमेरा'])) return { __camera: true };
      return null;
    }
    if (step === 'confirm') {
      const yn = yesNo(alts);
      if (yn === true) return { __submit: true };
      if (yn === false) return { __change: true };
    }
    return null;
  };

  const apply = (patch) => {
    const { __camera, __submit, __change, __save, __keep, __draft, ...rest } = patch;
    if (__draft) setF((s) => ({ ...s, draft: { ...s.draft, ...__draft } }));
    if (__save && !__keep) saveDraft(__save);
    else if (__save && __keep) setF((s) => ({ ...s, draft: __save }));
    if (Object.keys(rest).length) setF((s) => ({ ...s, ...rest }));
    if (__camera) takePhoto();
    if (__submit) submit();
    if (__change) say(L('Tap the line you want to change.', 'जी ओळ बदलायची आहे तिच्यावर टॅप करा.'), lang);
  };

  // ---------- the conversation (only when voice is on) ----------
  const spokenQuestion = () => {
    if (fieldQuestion) return (f.fi || 0) === 0 && step === 'qty' && f.draft && f.draft.itemName ? `${mrName(f.draft.itemName)}. ${fieldQuestion}` : fieldQuestion;
    const names = (o) => o.slice(0, 4).map((x) => x.label).join(', ');
    if (step === 'crop' && cropOpts.length > 1) return `${question} ${names(cropOpts)}`;
    if (step === 'event' && eventOpts.length > 1) return `${question} ${names(eventOpts)}`;
    if (step === 'work') return `${question} ${names(workOpts)}`;
    if (step === 'pick' && pickOpts.length) return `${question} ${names(pickOpts)}`;
    if (step === 'type') return `${question} ${L('Farm, home, event or personal', 'शेती, घर, कार्यक्रम की वैयक्तिक')}`;
    if (step === 'qty' && f.draft) return `${mrName(f.draft.itemName)}. ${f.draft.unit ? L(`How many ${f.draft.unit}?`, `किती ${U(f.draft.unit)}?`) : L('How many?', 'किती?')}`;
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
      await say(L('Sorry, I did not understand. Please say it again or tap.', 'माफ करा, समजले नाही. पुन्हा सांगा किंवा टॅप करा.'), lang);
    }
    if (turn.current === my) setMode('idle');
  };
  useEffect(() => {
    if (!voiceOn) return undefined;
    if ((step === 'crop' && cropOpts.length === 1) || (step === 'event' && eventOpts.length === 1)) return undefined;
    const t = setTimeout(converse, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, voiceOn, done, f.draft ? 1 : 0, f.fi || 0]);
  useEffect(
    () => () => {
      alive.current = false;
      turn.current++;
      stopListening();
      stopSpeaking();
    },
    []
  );
  const quiet = () => {
    turn.current++;
    stopListening();
    stopSpeaking();
    setMode('idle');
  };
  const tap = (patch) => {
    quiet();
    apply(patch);
  };
  // a small microphone after a text box: fills that box with what is said
  const listenInto = async (cb) => {
    if (!(await micPermission())) return Alert.alert(L('Microphone', 'मायक्रोफोन'), L('Allow the microphone to speak.', 'बोलण्यासाठी मायक्रोफोनला परवानगी द्या.'));
    quiet();
    const my = turn.current;
    setMode('listening');
    setHeard('');
    const { alts } = await listenOnce(lang, 9000);
    if (turn.current !== my) return;
    setMode('idle');
    if (alts.length) cb(freeText(alts) || alts[0], alts);
  };
  const Mic = ({ onText, numeric }) => (
    <TouchableOpacity
      onPress={() => listenInto((t, alts) => onText(numeric ? String(spokenNumber(alts) || '') : t))}
      style={{ width: 52, height: 52, borderRadius: 26, marginLeft: 8, backgroundColor: mode === 'listening' ? '#E53935' : DK, alignItems: 'center', justifyContent: 'center' }}
    >
      <Ionicons name="mic" size={24} color="#fff" />
    </TouchableOpacity>
  );
  const startVoice = async () => {
    if (!(await micPermission())) return Alert.alert(L('Microphone', 'मायक्रोफोन'), L('Allow the microphone to speak.', 'बोलण्यासाठी मायक्रोफोनला परवानगी द्या.'));
    if (voiceOn) converse();
    else setVoiceOn(true);
  };

  // ---------- photo / submit ----------
  const takePhoto = async () => {
    quiet();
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
  const lineText = (l) => {
    if (lineMode === 'labour') return `${l.itemName}${l.workName ? ` (${mrName(l.workName)})` : ''} · ${l.qty} ${U('days')} × ₹${l.rate || 0}`;
    if (lineMode === 'pumps') return `${mrName(l.itemName)} · ${l.pumps} ${L('pumps', 'पंप')}${l.mlPerPump ? ` × ${l.mlPerPump} ml` : ''}`;
    return `${mrName(l.itemName)}${Number(l.qty) > 0 ? ` · ${l.qty} ${U(l.unit)}` : ''}${Number(l.rate) > 0 ? ` × ₹${l.rate}` : ''}`;
  };
  const summarySpoken = () =>
    [typeLabel && typeLabel.label, f.crop && `${mrName(f.crop.cropName)} ${placeName(f.crop.farmName)}`, f.category === 'farm' && f.subTypeLabel && mrName(f.subTypeLabel), f.event && mrName(f.event.name), f.category !== 'farm' && f.subTypeLabel && mrName(f.subTypeLabel), f.desc, f.category === 'other' ? `${f.freeName || ''} ${f.freeQty || ''}` : null, ...(f.lines || []).map((l) => lineText(l).replace(/[·×₹]/g, ' ')), f.asPerBill ? L('amount as per bill', 'रक्कम बिलाप्रमाणे') : rupeesText(effAmount, lang), f.userPaid ? L('you already paid it', 'तुम्ही आधीच दिले') : null]
      .filter(Boolean)
      .join('. ');

  const submit = async () => {
    if (busy) return;
    quiet();
    setBusy(true);
    try {
      // the same item lines the form saves (one section per crop)
      const groups = new Map();
      (f.lines || []).forEach((l) => {
        const c = f.category === 'farm' ? l.crop || f.crop : null;
        const k = c ? c.id : '_';
        if (!groups.has(k)) groups.set(k, { crop: c, lines: [] });
        groups.get(k).lines.push(l);
      });
      const sections = [...groups.values()];
      const m = lineMode === 'text' || lineMode === 'amount' ? lineMode : lineMode;
      const items = lineMode === 'text' ? (f.desc ? [{ itemName: f.desc, quantity: null, unit: '', rate: null, amount: 0, cropId: null, cropName: null, farmId: null, farmName: null }] : []) : lineMode === 'amount' ? [] : flattenItems(sections, m);
      const amount = effAmount;
      const typeName = f.subTypeLabel || (typeLabel ? typeLabel.en : 'Expense');
      const title = items.length && lineMode !== 'text' ? autoTitle(items, typeName) : f.desc || typeName;
      const crop0 = f.category === 'farm' ? f.crop || (f.lines[0] && f.lines[0].crop) : null;
      const d = {
        category: f.category,
        subType: f.subType || null,
        subTypeLabel: f.subTypeLabel || null,
        childId: null,
        childName: '',
        personId: null,
        personName: '',
        fertilizerId: null,
        fertilizerName: f.subType === 'fertilizer' ? [...new Set(items.map((i) => i.itemName))].join(', ') : null,
        title,
        description: lineMode === 'text' ? '' : f.desc || '',
        event: f.category === 'event' ? f.event : null,
        crops: f.category === 'farm' ? [...new Map(sections.filter((s) => s.crop).map((s) => [s.crop.id, s.crop])).values()].concat(sections.length ? [] : crop0 ? [crop0] : []) : [],
        items,
        amount,
        amountPending: !(amount > 0),
        expenseDate: todayISO(),
        vendor: null,
        forUser: null,
        userPaid: f.userPaid ? { amount: f.userPaid.amount, mode: f.userPaid.mode, date: todayISO() } : null,
      };
      if (f.category === 'other') {
        const q = String(f.freeQty || '').trim();
        const qn = q.match(/^\s*([\d.]+)\s*(.*)$/);
        Object.assign(d, {
          title: f.freeName.trim(),
          description: q ? `${L('Quantity', 'किती')}: ${q}` : '',
          items: [{ itemName: f.freeName.trim(), quantity: qn ? Number(qn[1]) : null, unit: qn ? qn[2].trim() : q, rate: null, amount: Number(d.amount) || 0, cropId: null, cropName: null, farmId: null, farmName: null }],
          subType: null,
          subTypeLabel: null,
          fertilizerName: null,
        });
      }
      const ref = await createExpense(profile, d);
      if (f.bill) await uploadBill(ref.id, f.bill, profile).catch(() => Alert.alert(L('Bill photo', 'बिलाचा फोटो'), L('The expense was sent, but the photo did not upload. Open the expense to add it again.', 'खर्च पाठवला, पण फोटो अपलोड झाला नाही. खर्च उघडून पुन्हा जोडा.')));
      setDone(true);
      if (voiceOn) say(L('Done. Your expense was sent to the admin.', 'झाले. तुमचा खर्च ॲडमिनकडे पाठवला आहे.'), lang);
    } catch (e) {
      const msg = isDuplicateError(e) ? L('This expense was already sent today.', 'हा खर्च आज आधीच पाठवला आहे.') : e.message;
      Alert.alert(L('Not sent', 'पाठवला नाही'), msg);
    } finally {
      setBusy(false);
    }
  };

  // ---------- pieces ----------
  const stepNo = { type: 0, paid: 4, paidHow: 4, paidAmt: 4, free: 2, crop: 1, work: 1, event: 1, what: 1, pick: 2, qty: 2, labour: 2, pumps: 2, more: 2, text: 2, amount: 3, photo: 4, confirm: 5 }[step] || 0;
  const crumbs = [typeLabel && `${typeLabel.emoji} ${typeLabel.label}`, f.crop && placeName(f.crop.farmName), f.subTypeLabel && mrName(f.subTypeLabel), f.event && mrName(f.event.name), f.lines.length ? `${f.lines.length} ${word}` : null].filter(Boolean).join(' · ');

  const Option = ({ o, onPress }) => (
    <TouchableOpacity activeOpacity={0.85} onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderWidth: 2, borderColor: '#E3E8E5', borderRadius: 20, padding: 12, marginBottom: 10 }}>
      <Text style={{ fontSize: 32, width: 48, textAlign: 'center' }}>{o.emoji}</Text>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 19, fontWeight: '800', color: '#1A1F1C' }} numberOfLines={2}>{o.label}</Text>
        {o.sub ? <Text style={{ fontSize: 12, color: '#6B7570' }}>{o.sub}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={24} color="#9AA39F" />
    </TouchableOpacity>
  );
  const Tiles = ({ opts, onPick }) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: 14 }}>
      {opts.map((o) => (
        <TouchableOpacity key={o.key} activeOpacity={0.85} onPress={() => onPick(o)} style={{ width: '48%', backgroundColor: o.bg || '#fff', borderRadius: 22, borderWidth: 2, borderColor: (o.color || '#9AA39F') + '33', alignItems: 'center', paddingVertical: 16, paddingHorizontal: 6, marginBottom: 12 }}>
          <Text style={{ fontSize: 42 }}>{o.emoji}</Text>
          <Text style={{ fontSize: 18, fontWeight: '800', color: o.color || '#1A1F1C', textAlign: 'center' }} numberOfLines={2}>{o.label}</Text>
          {o.sub ? <Text style={{ fontSize: 12, color: '#6B7570' }}>{o.sub}</Text> : null}
        </TouchableOpacity>
      ))}
    </View>
  );
  const BigBtn = ({ title, emoji, onPress, primary, disabled }) => (
    <TouchableOpacity disabled={disabled} onPress={onPress} activeOpacity={0.85} style={{ flex: 1, backgroundColor: primary ? (disabled ? '#B9C4BE' : G) : '#fff', borderWidth: primary ? 0 : 2, borderColor: '#E3E8E5', borderRadius: 22, paddingVertical: 15, alignItems: 'center', marginTop: 12 }}>
      <Text style={{ fontSize: 18, fontWeight: '800', color: primary ? '#fff' : '#1A1F1C' }}>{emoji ? `${emoji} ` : ''}{title}</Text>
    </TouchableOpacity>
  );
  const setDraft = (p) => setF((s) => ({ ...s, draft: { ...s.draft, ...p } }));

  let body = null;
  if (done) {
    body = (
      <View style={{ alignItems: 'center', marginTop: 40 }}>
        <Text style={{ fontSize: 72 }}>🎉</Text>
        <Text style={{ fontSize: 26, fontWeight: '800', color: '#1A1F1C', marginTop: 8 }}>{L('Expense sent!', 'खर्च पाठवला!')}</Text>
        <Text style={{ fontSize: 15, color: '#6B7570', marginTop: 4, textAlign: 'center' }}>{L('The admin will approve it.', 'ॲडमिन मंजूर करतील.')}</Text>
        <View style={{ flexDirection: 'row', gap: 12, marginTop: 20, alignSelf: 'stretch' }}>
          <BigBtn primary emoji="➕" title={L('Another', 'आणखी खर्च')} onPress={() => { setDone(false); setF({ ...blank, category: null }); }} />
          <BigBtn emoji="🏠" title={L('Home', 'होम')} onPress={() => navigation.goBack()} />
        </View>
      </View>
    );
  } else if (step === 'type') body = <Tiles opts={typeOpts} onPick={(o) => tap({ category: o.key })} />;
  else if (step === 'crop')
    body = cropOpts.length ? (
      <View style={{ marginTop: 14 }}>{cropOpts.map((o) => <Option key={o.key} o={o} onPress={() => tap({ crop: o.crop, lines: f.lines.map((l) => (l.crop ? l : { ...l, crop: o.crop })) })} />)}</View>
    ) : (
      <Text style={{ marginTop: 20, color: '#6B7570', fontSize: 16 }}>{L('No crop is growing now. Ask the admin to add the crop.', 'सध्या कोणतेही पीक नाही. ॲडमिनला पीक जोडायला सांगा.')}</Text>
    );
  else if (step === 'work') body = <Tiles opts={workOpts} onPick={(o) => tap({ subType: o.key, subTypeLabel: (lists.farmTypes.find((w) => w.key === o.key) || {}).label })} />;
  else if (step === 'event')
    body = eventOpts.length ? (
      <View style={{ marginTop: 14 }}>{eventOpts.map((o) => <Option key={o.key} o={o} onPress={() => tap({ event: o.event })} />)}</View>
    ) : (
      <Text style={{ marginTop: 20, color: '#6B7570', fontSize: 16 }}>{L('No event is open for you. Ask the admin to add you to the event.', 'तुमच्यासाठी कोणताही कार्यक्रम चालू नाही. ॲडमिनला तुम्हाला कार्यक्रमात जोडायला सांगा.')}</Text>
    );
  else if (step === 'what') body = <Tiles opts={[...whatOpts, { key: '__other', label: L('Other', 'इतर'), emoji: '📝' }]} onPick={(o) => tap(o.key === '__other' ? { whatOther: true } : { subType: o.key, subTypeLabel: o.raw.label })} />;
  else if (step === 'pick')
    body = (
      <View>
        <Tiles
          opts={[...pickOpts.map((o) => ({ ...o, sub: o.raw.defaultRate ? `₹${o.raw.defaultRate} / ${U(o.raw.unit || 'Bag')}` : undefined })), { key: '__other', label: L('Other', 'इतर'), emoji: '📝' }]}
          onPick={(o) => tap(o.key === '__other' ? { draft: { ...newLine(f, null), itemName: '', custom: true }, fi: 0 } : { draft: newLine(f, o.raw), fi: 0 })}
        />
      </View>
    );
  else if (step === 'qty' && f.draft) body = <QtyForm L={L} U={U} lang={lang} Mic={Mic} field={voiceOn ? field : null} d={f.draft} set={setDraft} units={lists.units} needName={lineMode !== 'item' || !!f.draft.custom} onSave={() => tap({ __save: f.draft })} BigBtn={BigBtn} />;
  else if (step === 'labour' && f.draft) body = <LabourForm L={L} lang={lang} Mic={Mic} field={voiceOn ? field : null} d={f.draft} set={setDraft} works={lists.workTypes || []} onSave={() => tap({ __save: f.draft })} BigBtn={BigBtn} />;
  else if (step === 'pumps' && f.draft) body = <PumpForm L={L} lang={lang} Mic={Mic} field={voiceOn ? field : null} d={f.draft} set={setDraft} onSave={() => tap({ __save: f.draft })} BigBtn={BigBtn} />;
  else if (step === 'more')
    body = (
      <View style={{ marginTop: 14 }}>
        <LinesCard lines={f.lines} text={lineText} amount={(l) => lineAmount(l)} lang={lang} onRemove={(i) => tap({ lines: f.lines.filter((_, j) => j !== i) })} />
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <BigBtn emoji="➕" title={L(`Another ${word}`, `आणखी ${word}`)} onPress={() => tap({ adding: true })} />
          <BigBtn primary emoji="✅" title={L('Next', 'पुढे')} onPress={() => tap({ more: true })} />
        </View>
      </View>
    );
  else if (step === 'free')
    body = (
      <View style={{ marginTop: 14 }}>
        <Text style={{ fontSize: 14, color: '#6B7570', fontWeight: '700', marginBottom: 4 }}>📝 {L('Expense', 'खर्च')} *</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <TextInput value={f.freeName || ''} onChangeText={(v) => setF((s) => ({ ...s, freeName: v }))} placeholder={L('e.g. tractor repair, rope, tarpaulin', 'उदा. ट्रॅक्टर दुरुस्ती, दोरी, ताडपत्री')} style={{ flex: 1, backgroundColor: '#fff', borderRadius: 18, borderWidth: 2, borderColor: voiceOn && field === 'name' ? G : '#E3E8E5', padding: 12, fontSize: 18 }} />
          <Mic onText={(t) => setF((s) => ({ ...s, freeName: t }))} />
        </View>
        <Text style={{ fontSize: 14, color: '#6B7570', fontWeight: '700', marginTop: 14, marginBottom: 4 }}>🔢 {L('Quantity', 'किती')}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <TextInput value={f.freeQty || ''} onChangeText={(v) => setF((s) => ({ ...s, freeQty: v }))} placeholder={L('e.g. 2 pieces, 10 metres', 'उदा. २ नग, १० मीटर')} style={{ flex: 1, backgroundColor: '#fff', borderRadius: 18, borderWidth: 2, borderColor: voiceOn && field === 'qty' ? G : '#E3E8E5', padding: 12, fontSize: 18 }} />
          <Mic onText={(t) => setF((s) => ({ ...s, freeQty: t }))} />
        </View>
        <Text style={{ fontSize: 14, color: '#6B7570', fontWeight: '700', marginTop: 14, marginBottom: 4 }}>💰 {L('Amount (optional)', 'रक्कम (माहीत असल्यास)')}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 18, borderWidth: 2, borderColor: voiceOn && (field === 'amt' || field === 'know') ? G : '#E3E8E5', padding: 12 }}>
            <Text style={{ fontSize: 22, fontWeight: '800', color: '#6B7570', marginRight: 6 }}>₹</Text>
            <TextInput value={f.freeAmount || ''} onChangeText={(v) => setF((s) => ({ ...s, freeAmount: v.replace(/[^0-9.]/g, '') }))} keyboardType="decimal-pad" placeholder="0" style={{ flex: 1, fontSize: 22, fontWeight: '800', padding: 0, color: '#1A1F1C' }} />
          </View>
          <Mic numeric onText={(t) => setF((s) => ({ ...s, freeAmount: t }))} />
        </View>
        <BigBtn
          primary
          title={`${L('Next', 'पुढे')} ›`}
          disabled={!(f.freeName || '').trim()}
          onPress={() => tap({ freeDone: true, amount: Number(f.freeAmount) > 0 ? Number(f.freeAmount) : null, asPerBill: !(Number(f.freeAmount) > 0) })}
        />
      </View>
    );
  else if (step === 'text')
    body = (
      <View style={{ marginTop: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <TextInput value={f.desc || ''} onChangeText={(v) => setF((s) => ({ ...s, desc: v }))} placeholder={L('e.g. school fees for June', 'उदा. जूनची शाळेची फी')} multiline style={{ flex: 1, backgroundColor: '#fff', borderRadius: 18, borderWidth: 2, borderColor: G, padding: 14, fontSize: 18, minHeight: 90 }} />
          <Mic onText={(t) => setF((s) => ({ ...s, desc: t }))} />
        </View>
        <BigBtn primary title={`${L('Next', 'पुढे')} ›`} disabled={!(f.desc || '').trim()} onPress={() => tap({ textDone: true })} />
      </View>
    );
  else if (step === 'amount')
    body = (
      <View>
        <AmountPad lang={lang} L={L} value={f.pad || ''} setValue={(v) => setF((s) => ({ ...s, pad: v }))} onDone={(n) => tap({ amount: n, asPerBill: false, forceAmount: false })} />
        <TouchableOpacity onPress={() => tap({ asPerBill: true, amount: null, forceAmount: false })} style={{ marginTop: 6, backgroundColor: '#fff', borderWidth: 2, borderColor: '#E3E8E5', borderRadius: 20, paddingVertical: 14, alignItems: 'center' }}>
          <Text style={{ fontSize: 17, fontWeight: '800', color: '#6B7570' }}>🧾 {L("Don't know — as per bill", 'माहीत नाही — बिलाप्रमाणे')}</Text>
        </TouchableOpacity>
      </View>
    );
  else if (step === 'paid')
    body = (
      <View style={{ flexDirection: 'row', gap: 12, marginTop: 16 }}>
        <TouchableOpacity activeOpacity={0.85} onPress={() => tap({ userPaid: null })} style={{ flex: 1, backgroundColor: '#fff', borderWidth: 2, borderColor: '#E3E8E5', borderRadius: 24, paddingVertical: 20, alignItems: 'center' }}>
          <Text style={{ fontSize: 48 }}>⏳</Text>
          <Text style={{ fontSize: 17, fontWeight: '800', color: '#1A1F1C', textAlign: 'center' }}>{L('No, not paid yet', 'नाही, अजून दिले नाहीत')}</Text>
        </TouchableOpacity>
        <TouchableOpacity activeOpacity={0.85} onPress={() => tap({ paidAsk: true })} style={{ flex: 1, backgroundColor: '#E8F5E9', borderWidth: 2, borderColor: G, borderRadius: 24, paddingVertical: 20, alignItems: 'center' }}>
          <Text style={{ fontSize: 48 }}>💵</Text>
          <Text style={{ fontSize: 17, fontWeight: '800', color: G, textAlign: 'center' }}>{L('Yes, I paid it', 'हो, मी दिले')}</Text>
        </TouchableOpacity>
      </View>
    );
  else if (step === 'paidHow')
    body = (
      <View style={{ marginTop: 14 }}>
        {effAmount > 0 ? <Text style={{ textAlign: 'center', fontSize: 30, fontWeight: '800', color: G, marginBottom: 8 }}>₹{effAmount.toLocaleString('en-IN')}</Text> : null}
        {[
          ['💵', 'Cash', L('Cash', 'रोख')],
          ['📱', 'UPI', L('UPI / PhonePe / GPay', 'फोनपे / GPay / UPI')],
          ['🏦', 'Bank Transfer', L('Bank Transfer', 'बँक ट्रान्सफर')],
        ].map(([e, k, label]) => (
          <TouchableOpacity key={k} activeOpacity={0.85} onPress={() => tap(effAmount > 0 ? { userPaid: { amount: effAmount, mode: k } } : { paidMode: k })} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderWidth: 2, borderColor: '#E3E8E5', borderRadius: 20, padding: 14, marginBottom: 10 }}>
            <Text style={{ fontSize: 34, width: 52, textAlign: 'center' }}>{e}</Text>
            <Text style={{ flex: 1, fontSize: 19, fontWeight: '800', color: '#1A1F1C' }}>{label}</Text>
            <Ionicons name="chevron-forward" size={22} color="#9AA39F" />
          </TouchableOpacity>
        ))}
      </View>
    );
  else if (step === 'paidAmt') body = <AmountPad lang={lang} L={L} value={f.paidPad || ''} setValue={(v) => setF((s) => ({ ...s, paidPad: v }))} onDone={(n) => tap({ userPaid: { amount: n, mode: f.paidMode } })} />;
  else if (step === 'photo')
    body = (
      <View style={{ marginTop: 18 }}>
        <TouchableOpacity activeOpacity={0.85} onPress={takePhoto} style={{ backgroundColor: '#2D6CDF', borderRadius: 26, paddingVertical: 26, alignItems: 'center' }}>
          <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: '#ffffff30', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="camera" size={42} color="#fff" />
          </View>
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 22, marginTop: 10 }}>📷 {L('Take photo', 'फोटो काढा')}</Text>
        </TouchableOpacity>
        <BigBtn emoji="🙅" title={L('No bill, go on', 'बिल नाही, पुढे चला')} onPress={() => tap({ bill: null })} />
      </View>
    );
  else if (step === 'confirm') {
    const rows = [
      [typeLabel.emoji, L('Type', 'प्रकार'), typeLabel.label, { ...blank, category: null }],
      f.crop && f.category === 'farm' && [cropEmoji(f.crop.cropName), L('Crop', 'पीक'), `${mrName(f.crop.cropName)} · ${placeName(f.crop.farmName)}`, { crop: null, lines: f.lines.map((l) => ({ ...l, crop: null })) }],
      f.subTypeLabel && [f.category === 'farm' ? FARM_WORK_EMOJI[f.subType] || '🌾' : itemEmoji(f.subTypeLabel), f.category === 'farm' ? L('Work', 'काम') : L('For', 'कशासाठी'), mrName(f.subTypeLabel), { subType: null, subTypeLabel: null, lines: [], more: false, draft: null }],
      f.event && ['🎉', L('Event', 'कार्यक्रम'), mrName(f.event.name), { event: null, lines: [], more: false }],
      f.desc && ['📝', L('Details', 'तपशील'), f.desc, { textDone: false }],
      f.category === 'other' && ['📝', L('Expense', 'खर्च'), `${f.freeName}${f.freeQty ? ` · ${f.freeQty}` : ''}`, { freeDone: false }],
      ...f.lines.map((l, i) => [lineMode === 'labour' ? '👷' : itemEmoji(l.itemName), `${i + 1}.`, `${lineText(l)}${l.crop && f.category === 'farm' && !f.crop ? `\n→ ${mrName(l.crop.cropName)} · ${placeName(l.crop.farmName)}` : ''}`, { lines: f.lines.filter((_, j) => j !== i), more: f.lines.length > 1 }]),
      ['💰', L('Amount', 'रक्कम'), f.asPerBill ? L('As per bill', 'बिलाप्रमाणे') : `₹${effAmount}`, f.category === 'other' ? { freeDone: false } : { amount: null, asPerBill: false, pad: String(effAmount || ''), forceAmount: true }],
      ['💵', L('Paid by me', 'मी दिले का?'), f.userPaid ? `${L('Yes', 'हो')} · ₹${f.userPaid.amount} · ${f.userPaid.mode === 'Cash' ? L('Cash', 'रोख') : f.userPaid.mode === 'UPI' ? 'UPI' : L('Bank', 'बँक')}` : L('Not paid yet', 'अजून नाही'), { userPaid: undefined, paidAsk: false, paidMode: null, paidPad: '' }],
      ['📅', L('Day', 'दिवस'), L('Today', 'आज'), null],
      ['📷', L('Bill', 'बिल'), f.bill ? L('Photo added ✓', 'फोटो जोडला ✓') : L('No photo', 'फोटो नाही'), { bill: undefined }],
    ].filter(Boolean);
    body = (
      <View>
        <View style={{ backgroundColor: '#fff', borderRadius: 24, paddingHorizontal: 14, marginTop: 14, elevation: 2 }}>
          {rows.map(([e, l, v, clear], i) => (
            <TouchableOpacity key={`${l}${i}`} disabled={!clear} onPress={() => tap(clear)} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderTopWidth: i ? 1 : 0, borderTopColor: '#EEF1EF' }}>
              <Text style={{ fontSize: 26, width: 40, textAlign: 'center' }}>{e}</Text>
              <Text style={{ fontSize: 13, color: '#6B7570', width: 64 }}>{l}</Text>
              <Text style={{ flex: 1, fontSize: 16, fontWeight: '800', color: '#1A1F1C' }}>{v}</Text>
              {clear ? <Ionicons name="create-outline" size={18} color="#9AA39F" /> : null}
            </TouchableOpacity>
          ))}
        </View>
        <Text style={{ color: '#6B7570', fontSize: 12, textAlign: 'center', marginTop: 6 }}>{L('Tap a line to change it', 'बदलण्यासाठी ओळीवर टॅप करा')}</Text>
        <View style={{ flexDirection: 'row', gap: 12, marginTop: 6 }}>
          <TouchableOpacity onPress={() => tap({ ...blank, category: null })} style={{ flex: 1, backgroundColor: '#fff', borderWidth: 3, borderColor: '#E53935', borderRadius: 24, paddingVertical: 14, alignItems: 'center', marginTop: 12 }}>
            <Text style={{ fontSize: 30 }}>✖️</Text>
            <Text style={{ fontSize: 16, fontWeight: '800', color: '#E53935' }}>{L('No, start again', 'नाही, पुन्हा')}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={submit} disabled={busy} style={{ flex: 1.4, backgroundColor: G, borderRadius: 24, paddingVertical: 14, alignItems: 'center', marginTop: 12 }}>
            {busy ? <ActivityIndicator color="#fff" style={{ height: 36 }} /> : <Text style={{ fontSize: 30 }}>✅</Text>}
            <Text style={{ fontSize: 18, fontWeight: '800', color: '#fff' }}>{L('Yes, send', 'हो, पाठवा')}</Text>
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
          <Text style={{ flex: 1, color: '#fff', fontSize: 16, fontWeight: '800', marginHorizontal: 10 }} numberOfLines={1}>{crumbs || L('New expense', 'नवीन खर्च')}</Text>
          {voiceOn ? (
            <TouchableOpacity onPress={() => (quiet(), setVoiceOn(false))} style={{ height: 40, borderRadius: 20, paddingHorizontal: 12, backgroundColor: '#ffffff26', alignItems: 'center', justifyContent: 'center', flexDirection: 'row' }}>
              <Ionicons name="volume-mute" size={18} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: '800', marginLeft: 4 }}>{L('Voice off', 'आवाज बंद')}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        {!done ? (
          <View style={{ flexDirection: 'row', justifyContent: 'center', marginTop: 10 }}>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <View key={i} style={{ width: i === stepNo ? 22 : 8, height: 8, borderRadius: 4, marginHorizontal: 3, backgroundColor: i <= stepNo ? '#fff' : '#ffffff55' }} />
            ))}
          </View>
        ) : null}
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: voiceOn ? 130 : 110 }} keyboardShouldPersistTaps="handled">
        {!done ? (
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', marginTop: 16 }}>
            {voiceOn ? (
              <TouchableOpacity onPress={converse} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
                <Ionicons name="volume-high" size={22} color={G} />
              </TouchableOpacity>
            ) : null}
            <View style={{ flex: 1, backgroundColor: '#fff', borderRadius: 20, borderTopLeftRadius: voiceOn ? 4 : 20, padding: 13, elevation: 2 }}>
              <Text style={{ fontSize: 21, fontWeight: '800', color: '#1A1F1C' }}>{question}</Text>
              {hint ? <Text style={{ fontSize: 13, color: '#6B7570', marginTop: 3 }}>{hint}</Text> : null}
              {voiceOn && fieldQuestion ? <Text style={{ fontSize: 16, color: G, fontWeight: '800', marginTop: 6 }}>🎤 {fieldQuestion}</Text> : null}
            </View>
          </View>
        ) : null}
        {body}
      </ScrollView>
      {!done ? (
        voiceOn ? (
          <View style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 14, backgroundColor: '#fff', borderRadius: 26, padding: 12, flexDirection: 'row', alignItems: 'center', elevation: 8 }}>
            <TouchableOpacity onPress={startVoice} style={{ width: 62, height: 62, borderRadius: 31, backgroundColor: mode === 'listening' ? '#E53935' : DK, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="mic" size={30} color="#fff" />
            </TouchableOpacity>
            <Text style={{ flex: 1, marginLeft: 12, fontSize: 15, color: '#1A1F1C', fontWeight: mode === 'listening' ? '800' : '400' }} numberOfLines={2}>
              {mode === 'listening' ? (heard ? `${L('Heard', 'ऐकले')}: "${heard}"` : L('Listening… speak now', 'ऐकत आहे… बोला')) : mode === 'speaking' ? L('Speaking…', 'बोलत आहे…') : L('Tap the microphone to speak', 'बोलण्यासाठी माइकवर टॅप करा')}
            </Text>
          </View>
        ) : ['free', 'text', 'qty', 'labour', 'pumps'].includes(step) || f.otherOpen ? null : (
          <TouchableOpacity onPress={startVoice} activeOpacity={0.85} style={{ position: 'absolute', right: 18, bottom: insets.bottom + 18, height: 56, borderRadius: 28, paddingHorizontal: 18, backgroundColor: DK, flexDirection: 'row', alignItems: 'center', elevation: 8 }}>
            <Ionicons name="mic" size={24} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: 16, marginLeft: 6 }}>{L('Speak', 'बोला')}</Text>
          </TouchableOpacity>
        )
      ) : null}
    </View>
  );
}

// ---------- small forms ----------
const box = { backgroundColor: '#fff', borderRadius: 18, borderWidth: 2, borderColor: '#E3E8E5', padding: 12, fontSize: 18 };
function Counter({ value, set, lang, step = 1 }) {
  const n = Number(value) || 0;
  const show = (x) => (lang === 'mr' ? mrDigits(String(x)) : String(x));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
      <TouchableOpacity onPress={() => set(String(Math.max(0, r2(n - step))))} style={{ width: 62, height: 62, borderRadius: 31, backgroundColor: '#fff', borderWidth: 2, borderColor: '#E3E8E5', alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="remove" size={30} color="#1A1F1C" />
      </TouchableOpacity>
      <TextInput value={String(value)} onChangeText={(v) => set(v.replace(/[^0-9.]/g, ''))} keyboardType="decimal-pad" style={{ width: 110, textAlign: 'center', fontSize: 40, fontWeight: '800', color: G }} placeholder={show(0)} />
      <TouchableOpacity onPress={() => set(String(r2(n + step)))} style={{ width: 62, height: 62, borderRadius: 31, backgroundColor: G, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="add" size={30} color="#fff" />
      </TouchableOpacity>
    </View>
  );
}
function Money({ label, value, set }) {
  return (
    <View style={{ marginTop: 14 }}>
      <Text style={{ fontSize: 14, color: '#6B7570', fontWeight: '700', marginBottom: 4 }}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', ...box }}>
        <Text style={{ fontSize: 22, fontWeight: '800', color: '#6B7570', marginRight: 6 }}>₹</Text>
        <TextInput value={String(value || '')} onChangeText={(v) => set(v.replace(/[^0-9.]/g, ''))} keyboardType="decimal-pad" style={{ flex: 1, fontSize: 22, fontWeight: '800', color: '#1A1F1C', padding: 0 }} placeholder="0" />
      </View>
    </View>
  );
}
function Total({ d, L }) {
  const a = lineAmount(d);
  return a > 0 ? (
    <View style={{ marginTop: 12, backgroundColor: '#E8F5E9', borderRadius: 18, padding: 12, alignItems: 'center' }}>
      <Text style={{ fontSize: 13, color: '#1B7F5A', fontWeight: '700' }}>{L('Amount', 'रक्कम')}</Text>
      <Text style={{ fontSize: 30, fontWeight: '800', color: '#1B7F5A' }}>₹{a.toLocaleString('en-IN')}</Text>
    </View>
  ) : null;
}
function OtherName({ L, Mic, open, setOpen, onDone }) {
  const [v, setV] = useState('');
  if (!open)
    return (
      <TouchableOpacity onPress={() => setOpen(true)} style={{ backgroundColor: '#fff', borderWidth: 2, borderColor: '#E3E8E5', borderRadius: 20, paddingVertical: 14, alignItems: 'center' }}>
        <Text style={{ fontSize: 17, fontWeight: '800', color: '#1A1F1C' }}>➕ {L('Something else (type the name)', 'दुसरे काही (नाव लिहा)')}</Text>
      </TouchableOpacity>
    );
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <TextInput value={v} onChangeText={setV} autoFocus placeholder={L('Name', 'नाव')} style={{ ...box, flex: 1, borderColor: G }} />
        <Mic onText={setV} />
      </View>
      <TouchableOpacity disabled={!v.trim()} onPress={() => onDone(v.trim())} style={{ backgroundColor: v.trim() ? G : '#B9C4BE', borderRadius: 20, paddingVertical: 14, alignItems: 'center', marginTop: 10 }}>
        <Text style={{ color: '#fff', fontWeight: '800', fontSize: 18 }}>{L('Next', 'पुढे')} ›</Text>
      </TouchableOpacity>
    </View>
  );
}
// item + quantity (bags…) + rate → amount
function QtyForm({ L, U, lang, Mic, field, d, set, units, needName, onSave, BigBtn }) {
  const on = (k) => (field === k ? { borderColor: G } : null);
  const unitOpts = [...new Set([d.unit, ...(units || []).map((u) => u.key), 'Nos', 'Brass', 'Trip'].filter(Boolean))].slice(0, 7);
  const ok = String(d.itemName || '').trim() && (Number(d.qty) > 0 || Number(d.amount) > 0 || needName);
  return (
    <View style={{ marginTop: 14 }}>
      {needName ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 14 }}>
          <TextInput value={d.itemName} onChangeText={(v) => set({ itemName: v })} placeholder={L('What? e.g. rice, sugar', 'काय? उदा. तांदूळ, साखर')} style={{ ...box, flex: 1, ...on('name') }} />
          <Mic onText={(t) => set({ itemName: t })} />
        </View>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
          <Text style={{ fontSize: 34, marginRight: 10 }}>{itemEmoji(d.itemName)}</Text>
          <Text style={{ fontSize: 22, fontWeight: '800', color: '#1A1F1C', flex: 1 }}>{mrName(d.itemName)}</Text>
        </View>
      )}
      <Text style={{ fontSize: 14, color: '#6B7570', fontWeight: '700', textAlign: 'center', marginBottom: 6 }}>{d.unit ? L(`How many ${d.unit}?`, `किती ${U(d.unit)}?`) : L('How many?', 'किती?')}</Text>
      <Counter value={d.qty} set={(v) => set({ qty: v })} lang={lang} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', marginTop: 10 }}>
        {unitOpts.map((u) => (
          <TouchableOpacity key={u} onPress={() => set({ unit: u })} style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, margin: 4, backgroundColor: d.unit === u ? G : '#fff', borderWidth: 2, borderColor: d.unit === u ? G : '#E3E8E5' }}>
            <Text style={{ fontWeight: '800', color: d.unit === u ? '#fff' : '#1A1F1C' }}>{U(u)}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <Money label={d.unit ? L(`Rate per ${d.unit}`, `एका ${U(d.unit)}चा दर`) : L('Rate', 'दर')} value={d.rate} set={(v) => set({ rate: v })} />
      {!(Number(d.qty) > 0 && Number(d.rate) > 0) ? <Money label={L('or the amount', 'किंवा एकूण रक्कम')} value={d.amount} set={(v) => set({ amount: v })} /> : <Total d={d} L={L} />}
      <BigBtn primary emoji="✓" title={L('Save', 'ठीक आहे')} disabled={!ok} onPress={onSave} />
    </View>
  );
}
// labourer: name, work, days, rate per day
function LabourForm({ L, lang, Mic, field, d, set, works, onSave, BigBtn }) {
  const on = (k) => (field === k ? { borderColor: G } : null);
  const ok = String(d.itemName || '').trim() && (lineAmount(d) > 0 || Number(d.amount) > 0);
  return (
    <View style={{ marginTop: 14 }}>
      <Text style={{ fontSize: 14, color: '#6B7570', fontWeight: '700', marginBottom: 4 }}>👷 {L("Labourer's name", 'मजुराचे नाव')}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <TextInput value={d.itemName} onChangeText={(v) => set({ itemName: v })} placeholder={L('e.g. Ramesh', 'उदा. रमेश')} style={{ ...box, flex: 1, ...on('name') }} />
        <Mic onText={(t) => set({ itemName: t.replace(/[\d₹,.]+/g, '').trim() })} />
      </View>
      {works.length ? (
        <>
          <Text style={{ fontSize: 14, color: '#6B7570', fontWeight: '700', marginTop: 14, marginBottom: 4 }}>🛠️ {L('Work done', 'काय काम केले')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {works.map((w) => (
              <TouchableOpacity key={w.key} onPress={() => set({ workId: w.key, workName: w.label })} style={{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: 16, marginRight: 8, marginBottom: 8, backgroundColor: d.workId === w.key ? G : '#fff', borderWidth: 2, borderColor: d.workId === w.key ? G : '#E3E8E5' }}>
                <Text style={{ fontWeight: '800', fontSize: 15, color: d.workId === w.key ? '#fff' : '#1A1F1C' }}>{mrName(w.label)}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </>
      ) : null}
      <Text style={{ fontSize: 14, color: '#6B7570', fontWeight: '700', textAlign: 'center', marginTop: 14, marginBottom: 6 }}>📅 {L('How many days?', 'किती दिवस?')}</Text>
      <Counter value={d.qty} set={(v) => set({ qty: v })} lang={lang} step={0.5} />
      <Money label={L('Rate per day', 'रोजचा दर')} value={d.rate} set={(v) => set({ rate: v })} />
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
        {[300, 400, 500, 600].map((x) => (
          <TouchableOpacity key={x} onPress={() => set({ rate: String(x) })} style={{ flex: 1, backgroundColor: Number(d.rate) === x ? G : '#fff', borderRadius: 14, paddingVertical: 8, alignItems: 'center', borderWidth: 2, borderColor: Number(d.rate) === x ? G : '#E3E8E5' }}>
            <Text style={{ fontWeight: '800', color: Number(d.rate) === x ? '#fff' : '#1A1F1C' }}>₹{x}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <Total d={d} L={L} />
      <BigBtn primary emoji="✓" title={L('Save labourer', 'मजूर जतन करा')} disabled={!ok} onPress={onSave} />
    </View>
  );
}
// spray: pumps × ml per pump; amount optional
function PumpForm({ L, lang, Mic, field, d, set, onSave, BigBtn }) {
  return (
    <View style={{ marginTop: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
        <Text style={{ fontSize: 34, marginRight: 10 }}>🐛</Text>
        <Text style={{ fontSize: 22, fontWeight: '800', color: '#1A1F1C', flex: 1 }}>{mrName(d.itemName)}</Text>
      </View>
      <Text style={{ fontSize: 14, color: '#6B7570', fontWeight: '700', textAlign: 'center', marginBottom: 6 }}>{L('How many pumps?', 'किती पंप?')}</Text>
      <Counter value={d.pumps} set={(v) => set({ pumps: v })} lang={lang} />
      <Text style={{ fontSize: 14, color: '#6B7570', fontWeight: '700', marginTop: 14, marginBottom: 4 }}>{L('ml per pump', 'एका पंपाला ml')}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <TextInput value={String(d.mlPerPump || '')} onChangeText={(v) => set({ mlPerPump: v.replace(/[^0-9.]/g, '') })} keyboardType="decimal-pad" placeholder="e.g. 30" style={{ ...box, flex: 1, ...(field === 'ml' ? { borderColor: G } : null) }} />
        <Mic numeric onText={(t) => set({ mlPerPump: t })} />
      </View>
      {pumpsMl(d) > 0 ? <Text style={{ textAlign: 'center', color: G, fontWeight: '800', fontSize: 16, marginTop: 8 }}>= {pumpsMl(d)} ml</Text> : null}
      <BigBtn primary emoji="✓" title={L('Save', 'ठीक आहे')} disabled={!(Number(d.pumps) > 0)} onPress={onSave} />
    </View>
  );
}
function LinesCard({ lines, text, amount, onRemove }) {
  return (
    <View style={{ backgroundColor: '#fff', borderRadius: 22, paddingHorizontal: 14, elevation: 2 }}>
      {lines.map((l, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderTopWidth: i ? 1 : 0, borderTopColor: '#EEF1EF' }}>
          <Text style={{ fontSize: 15, fontWeight: '800', color: '#1A1F1C', flex: 1 }}>{i + 1}. {text(l)}</Text>
          {amount(l) > 0 ? <Text style={{ fontWeight: '800', color: '#1B7F5A', marginHorizontal: 8 }}>₹{amount(l).toLocaleString('en-IN')}</Text> : null}
          <TouchableOpacity onPress={() => onRemove(i)} hitSlop={10}>
            <Ionicons name="trash-outline" size={18} color="#E53935" />
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
}

// big number pad
function AmountPad({ lang, L, value, setValue, onDone }) {
  const n = Number(value) || 0;
  const press = (k) => {
    if (k === 'del') return setValue(value.slice(0, -1));
    if (k === 'ok') return n > 0 && onDone(n);
    if (value.length >= 8) return;
    setValue((value + k).replace(/^0+/, ''));
  };
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok'];
  const shown = n ? n.toLocaleString('en-IN') : '0';
  return (
    <View>
      <View style={{ backgroundColor: '#fff', borderRadius: 24, padding: 16, alignItems: 'center', marginTop: 14, elevation: 2 }}>
        <Text style={{ fontSize: 44, fontWeight: '800', color: G }}>₹ {lang === 'mr' ? mrDigits(shown) : shown}</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
          {[100, 500, 1000].map((x) => (
            <TouchableOpacity key={x} onPress={() => setValue(String(n + x))} style={{ backgroundColor: '#F1F5F2', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6 }}>
              <Text style={{ fontWeight: '800', fontSize: 14 }}>+{x.toLocaleString('en-IN')}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: 14 }}>
        {keys.map((k) => (
          <TouchableOpacity key={k} onPress={() => press(k)} activeOpacity={0.7} style={{ width: '31.5%', height: 58, borderRadius: 18, marginBottom: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: k === 'ok' ? (n > 0 ? G : '#B9C4BE') : '#fff', elevation: k === 'ok' ? 0 : 1 }}>
            {k === 'del' ? <Ionicons name="backspace-outline" size={26} color="#1A1F1C" /> : k === 'ok' ? <Ionicons name="checkmark" size={30} color="#fff" /> : <Text style={{ fontSize: 26, fontWeight: '800', color: '#1A1F1C' }}>{k}</Text>}
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}
