import React, { useEffect, useRef, useState } from 'react';
import { View, Alert, TouchableOpacity, BackHandler, PanResponder } from 'react-native';
import { Text } from '../../i18n/Text';
import { StepCircles } from '../../components/SlideButton';
import StepArrow from '../../components/StepArrow';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useVendors, useExpenses, useEvents, useUsers, useCrops } from '../../hooks';
import { createExpense, createAdminExpense, uploadBill, resendWhatsApp, isDuplicateError } from '../../services/db';
import { BillPicker, BillGallery } from '../../components/Bills';
import ExpenseTypeFields, { useTypeLists, itemConfig, typeFieldsError, clearTypeFields } from '../../components/ExpenseTypeFields';
import LineItems from '../../components/LineItems';
import EventTiles from '../../components/EventTiles';
import FertTiles, { PumpTiles, LabourCards } from '../../components/FertTiles';
import { blankSection, blankLine, computeTotal, sectionsError, flattenItems, uniqueCrops, autoTitle } from '../../utils/lineItems';
import { Screen, Input, Chips, styles as ui } from '../../components/ui';
import Select from '../../components/Select';
import DateField from '../../components/DateField';
import CategoryTiles from '../../components/CategoryTiles';
import { catOf } from '../../utils/format';
import { colors, CATEGORIES, SUBCATEGORIES, EVENT_TYPES, PAYMENT_MODES, ENTRY_STYLES } from '../../theme';
import { todayISO, money, fmtDate } from '../../utils/format';

const blank = (category = 'home', crop = null) => ({ event: null, category, subType: null, childName: '', vendor: null, title: '', expenseDate: todayISO(), description: '', manualTotal: '', sections: [blankSection(crop)] });

// Used as the user's "New Request" screen and as "Add expense" for events (admin / supervisor / user).
export default function NewRequest({ navigation, route }) {
  const { profile } = useAuth();
  const isAdmin = profile.role === 'admin';
  const isSup = profile.role === 'supervisor';
  const fixedEventId = route?.params?.eventId || null;
  const fixedCropId = route?.params?.cropId || null;
  const crops = useCrops();
  const typeLists = useTypeLists();
  const events = useEvents(profile);
  const users = useUsers(isAdmin);
  const [forUserId, setForUserId] = useState('__me'); // supervisor: raise for self or on behalf of a user
  const [how, setHow] = useState('paid'); // admin only: 'paid' | 'assign'
  const [supId, setSupId] = useState(null);
  const [payMode, setPayMode] = useState('Cash');
  const vendors = useVendors();
  const myExpenses = useExpenses(profile);
  const [f, setF] = useState(blank(profile.role === 'admin' ? 'personal' : fixedEventId ? 'event' : fixedCropId ? 'farm' : 'home'));
  const [busy, setBusy] = useState(false);
  // from Event management → Payments: amount and what it is for come filled in
  const prefill = route?.params?.amount ? { itemName: route.params.note || '', amount: String(route.params.amount) } : null;
  const [entry, setEntry] = useState(prefill ? 'amount' : 'qty'); // item lines: qty × rate / rate & amount / amount only
  const [bills, setBills] = useState([]); // local files, uploaded on submit
  const [progress, setProgress] = useState('');
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v }));
  const [supPaid, setSupPaid] = useState(false); // supervisor already paid this expense
  const [payAmt, setPayAmt] = useState('');
  const [payRef, setPayRef] = useState('');
  const [step, setStep] = useState(1);
  const [reached, setReached] = useState(1);

  // Events this person can add expenses to (admin: all active; others: granted & active)
  const openEvents = (events || []).filter((e) => e.status === 'active');
  const fixedEvent = fixedEventId ? openEvents.find((e) => e.id === fixedEventId) : null;
  // Event expenses: chosen with the "Event" expense type
  // Personal expenses may optionally be linked to an event (e.g. travel for a function)
  const event = fixedEvent || (f.category === 'event' || f.category === 'personal' ? f.event : null);
  // Crops: farm expenses can be linked to a growing crop
  const activeCrops = (crops || []).filter((c) => c.status === 'active');
  const fixedCrop = fixedCropId ? (crops || []).find((c) => c.id === fixedCropId) : null;
  // Supervisors add expenses only for an event or a crop; users and admin can add any expense
  const supervisors = (users || []).filter((u) => u.role === 'supervisor' && u.status === 'approved');
  // Supervisor: only the users the admin granted to them
  const normalUsers = isSup ? (profile.managedUsers || []).map((id) => ({ id, name: profile.managedUserNames?.[id] || 'User' })) : [];


  const changeCategory = (c) =>
    setF((s) => ({ ...s, ...clearTypeFields, category: c, event: c === 'event' || c === 'personal' ? s.event : null, manualTotal: '', sections: [blankSection(fixedCrop || null)], vendor: s.vendor && (s.vendor.categories || []).includes(c) ? s.vendor : null }));

  // Crop screen → first crop section is that crop
  useEffect(() => {
    if (fixedCrop && !f.sections[0].crop) setF((s) => ({ ...s, sections: [{ ...s.sections[0], crop: fixedCrop }, ...s.sections.slice(1)] }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fixedCrop?.id]);
  // Farm type changes the item list (fertilizers vs. expense items) → clear chosen items, keep crops
  useEffect(() => {
    setF((s) => ({ ...s, manualTotal: '', sections: s.sections.map((sec, i) => ({ ...sec, lines: [prefill && i === 0 ? { ...blankLine(), ...prefill } : blankLine()] })) }));
  }, [f.subType]);

  // Item dropdown: fertilizers for Farm → Fertilizer, otherwise the admin's expense items for the category
  const isFertilizer = f.category === 'farm' && f.subType === 'fertilizer';
  const cfg = itemConfig(f.category, f.subType, typeLists, { eventType: event ? event.type : null });
  const itemOptions = cfg.options;
  const itemWord = cfg.word;
  // "Rate & amount" / "Amount only" turn item, grocery and clothing lines into priced lines without quantity
  const canChooseEntry = ['item', 'goods', 'goodsQty'].includes(cfg.mode);
  const mode = canChooseEntry && entry !== 'qty' ? 'item' : cfg.mode;
  const changeEntry = (k) => {
    setEntry(k);
    setF((s) => ({ ...s, manualTotal: '', sections: s.sections.map((sec) => ({ ...sec, lines: sec.lines.map((l) => ({ ...l, qty: '', ...(k === 'amount' ? { rate: '' } : {}) })) })) }));
  };
  const total = computeTotal(f.sections, mode, f.manualTotal);
  // fertilizer: tiles with a bag counter (one crop); "detailed entry" goes back to the full item lines
  const [fertDetailed, setFertDetailed] = useState(false);
  const useFertTiles = f.category === 'farm' && ['item', 'pumps', 'labour'].includes(cfg.mode) && !fertDetailed && f.sections.length === 1 && entry === 'qty';
  useEffect(() => setFertDetailed(false), [f.subType, f.category]);
  const setLines = (lines) => setF((s) => ({ ...s, sections: [{ ...s.sections[0], lines }] }));

  // Child names used before, for one-tap selection
  const childNames = [...new Set((myExpenses || []).map((e) => e.childName).filter(Boolean))].slice(0, 8);

  const submit = async () => {
    for (let k = 1; k <= 5; k++) {
      const err = stepError(k);
      if (err) {
        setStep(k);
        return Alert.alert(err[0], err[1]);
      }
    }
    if (f.category === 'event' && !event) return Alert.alert('Event', 'Choose the event.');
    const typeErr = typeFieldsError(f, typeLists);
    if (typeErr) return Alert.alert('Missing detail', typeErr);
    if (isAdmin && how === 'assign' && !supId) return Alert.alert('Supervisor', 'Choose a supervisor to process this expense.');
    const lineErr = sectionsError(f.sections, { itemWord, mode, manualTotal: f.manualTotal });
    if (lineErr) return Alert.alert('Missing detail', lineErr);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.expenseDate)) return Alert.alert('Invalid date', 'Use format YYYY-MM-DD.');
    setBusy(true);
    try {
      const forUser = isSup && forUserId !== '__me' ? normalUsers.find((u) => u.id === forUserId) : null;
      const items = flattenItems(f.sections, mode);
      const crops = f.category === 'farm' ? uniqueCrops(f.sections) : [];
      const data = {
        ...f,
        subType: f.subType === '__other' ? null : f.subType,
        event,
        crops,
        items,
        forUser,
        paid: isSup && supPaid ? { amount: Number(payAmt) > 0 ? Number(payAmt) : total, mode: payMode, ref: payRef, date: f.expenseDate } : null,
        amount: total,
        // amount filled in when paid (insecticide, or "text" items like stationery)
        amountPending: !(total > 0),
        title: f.title.trim() || (cfg.mode === 'text' ? f.subTypeLabel || 'Expense' : autoTitle(items, f.subTypeLabel || undefined)), // event expenses: just the expense name, not "Event: …"
        fertilizerName: isFertilizer ? [...new Set(items.map((i) => i.itemName))].join(', ') : null,
      };
      const ref = isAdmin
        ? await createAdminExpense(profile, data, { how, supervisor: supervisors.find((x) => x.id === supId), paymentMode: payMode })
        : await createExpense(profile, data);
      if (isAdmin && how === 'assign') resendWhatsApp(ref.id).catch(() => {}); // order to vendor, if WhatsApp is set up
      // Upload bills one by one after the request exists
      let failed = 0;
      for (let i = 0; i < bills.length; i++) {
        setProgress(`Uploading bill ${i + 1} of ${bills.length}…`);
        try {
          await uploadBill(ref.id, bills[i], profile);
        } catch (err) {
          failed += 1;
        }
      }
      setF(blank(isAdmin ? 'personal' : fixedEventId ? 'event' : fixedCropId ? 'farm' : 'home', fixedCrop || null));
      setBills([]);
      setSupPaid(false);
      setPayAmt('');
      setPayRef('');
      setStep(1);
      setReached(1);
      const okMsg = isAdmin
        ? how === 'paid'
          ? 'Expense added.'
          : 'Expense added and sent to the supervisor.'
        : isSup && supPaid
        ? 'Saved as paid. The admin will review it and settle with you.'
        : 'Your request has been sent to the admin for approval.';
      Alert.alert('Submitted', failed ? `${okMsg} But ${failed} bill(s) failed to upload. Open the expense to try again.` : okMsg);
      if (navigation.canGoBack()) navigation.goBack();
      else navigation.navigate('Home');
    } catch (e) {
      Alert.alert(isDuplicateError(e) ? 'Expense already exists' : 'Error', e.message);
    } finally {
      setBusy(false);
      setProgress('');
    }
  };

  const typeIcon = (e) => (EVENT_TYPES.find((t) => t.key === e.type) || EVENT_TYPES[3]).icon;
  const vendorOptions = (vendors || [])
    .filter((v) => v.active && (f.category === 'event' || (v.categories || []).includes(f.category)))
    .map((v) => ({ key: v.id, label: v.name, sub: [v.contactPerson, v.phone].filter(Boolean).join(' · '), icon: 'storefront-outline' }));

  // ---------- step by step ----------
  const STEPS = [
    { key: 'cat', label: 'Type', icon: 'apps' },
    { key: 'for', label: 'For', icon: 'location' },
    { key: 'amt', label: 'Amount', icon: 'calculator' },
    { key: 'det', label: 'Details', icon: 'create' },
    { key: 'bill', label: isAdmin ? 'Bill & pay' : 'Bill', icon: 'camera' },
    { key: 'rev', label: 'Review', icon: 'checkmark-done' },
  ];
  // why a step can't be left yet (null = fine)
  const stepError = (n, st = f) => {
    if (n === 1) return null;
    if (n === 2) {
      if (st.category === 'event' && !(fixedEvent || st.event)) return ['Event', 'Choose the event.'];
      const t = typeFieldsError(st, typeLists);
      return t ? ['Missing detail', t] : null;
    }
    if (n === 3) {
      const l = sectionsError(st.sections, { itemWord, mode, manualTotal: st.manualTotal });
      return l ? ['Missing detail', l] : null;
    }
    if (n === 4) return /^\d{4}-\d{2}-\d{2}$/.test(st.expenseDate) ? null : ['Invalid date', 'Choose the expense date.'];
    if (n === 5) {
      if (isAdmin && how === 'assign' && !supId) return ['Supervisor', 'Choose a supervisor to process this expense.'];
      if (isSup && supPaid && !(Number(payAmt || total) > 0)) return ['Amount paid', 'Enter the amount you paid.'];
    }
    return null;
  };
  const goStep = (n) => {
    if (n < 1 || n > STEPS.length) return;
    if (n > step) {
      for (let k = step; k < n; k++) {
        const err = stepError(k);
        if (err) {
          setStep(k);
          return Alert.alert(err[0], err[1]);
        }
      }
    }
    setStep(n);
    setReached((r) => Math.max(r, n));
  };
  // Tapping a tile moves on to "Expense for"
  const pickCategory = (c) => {
    changeCategory(c);
    setTimeout(() => {
      setStep(2);
      setReached((r) => Math.max(r, 2));
    }, 160);
  };

  // a tile on "Expense for" was tapped: go on to the amount
  const toAmount = () =>
    setTimeout(() => {
      setStep(3);
      setReached((r) => Math.max(r, 3));
    }, 180);

  // Phone back button: one step back first
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (step > 1) {
        setStep(step - 1);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [step]);

  // Swipe the page left / right to move between steps
  const stepRef = useRef(goStep);
  stepRef.current = { goStep, step };
  const swipe = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 30 && Math.abs(g.dx) > Math.abs(g.dy) * 2.2,
      onPanResponderRelease: (_, g) => {
        const { goStep: gs, step: cur } = stepRef.current;
        if (g.dx < -60 && g.vx < -0.25) gs(cur + 1);
        else if (g.dx > 60 && g.vx > 0.25) gs(cur - 1);
      },
    })
  ).current;

  const cat = catOf(f.category);
  const items = flattenItems(f.sections, mode);
  const totalText = !total && (cfg.mode === 'pumps' || cfg.mode === 'text') ? 'As per bill' : money(total);
  const forName = isSup && forUserId !== '__me' ? (normalUsers.find((u) => u.id === forUserId) || {}).name : 'Myself';
  const HEAD = ['What type of expense?', f.category === 'event' ? 'Which event?' : f.category === 'child' ? 'Which child?' : 'Expense for?', isFertilizer ? 'Which fertilizer?' : f.category === 'farm' && f.subType === 'labour' ? 'Who worked?' : f.category === 'farm' && f.subType === 'insecticide' ? 'Which insecticide?' : cfg.title || 'How much?', 'A few details', isAdmin || isSup ? 'Bill & payment' : 'Bill or quotation', 'Check and submit'];

  const catPill = (
    <View style={[ui.row, { alignSelf: 'flex-start', backgroundColor: cat.color + '18', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5, marginBottom: 14 }]}>
      <Ionicons name={cat.icon} size={14} color={cat.color} style={{ marginRight: 6 }} />
      <Text style={{ color: cat.color, fontWeight: '700', fontSize: 12 }} numberOfLines={1}>
        {cat.label}
        {f.subTypeLabel ? ` · ${f.subTypeLabel}` : ''}
        {event ? ` · ${event.name}` : ''}
        {total > 0 && step > 3 ? ` · ${money(total)}` : ''}
      </Text>
    </View>
  );

  const ReviewLine = ({ label, value, sub, n, last }) => (
    <TouchableOpacity onPress={() => goStep(n)} activeOpacity={0.7} style={[ui.row, { paddingVertical: 11, borderBottomWidth: last ? 0 : 1, borderBottomColor: '#EEF1EF', alignItems: 'flex-start' }]}>
      <Text style={{ color: colors.muted, fontSize: 13, width: 80 }}>{label}</Text>
      <View style={{ flex: 1, alignItems: 'flex-end' }}>
        <Text style={{ color: colors.text, fontWeight: '600', fontSize: 14, textAlign: 'right' }}>{value}</Text>
        {sub ? <Text style={{ color: colors.muted, fontSize: 12, textAlign: 'right' }}>{sub}</Text> : null}
      </View>
    </TouchableOpacity>
  );

  const footer =
    step === 1 ? (
      <Text style={{ textAlign: 'center', color: colors.muted, fontSize: 12, paddingVertical: 8 }}>Tap a type to go on · swipe the page between steps</Text>
    ) : (
      <StepArrow
        done={step - 1}
        total={STEPS.length}
        next={step < STEPS.length ? STEPS[step].label : ''}
        final={step === STEPS.length}
        busy={busy}
        label={busy && progress ? progress : undefined}
        onPress={step < STEPS.length ? () => goStep(step + 1) : submit}
      />
    );

  return (
    <View style={{ flex: 1 }} {...swipe.panHandlers}>
      <Screen narrow footer={footer}>
        <StepCircles steps={STEPS} current={step} reached={reached} onPick={goStep} />
        <Text style={{ fontSize: 24, fontWeight: '800', color: colors.text, marginBottom: step === 1 ? 4 : 8 }}>{HEAD[step - 1]}</Text>

        {step === 1 ? (
          <>
            <Text style={{ color: colors.muted, marginBottom: 16 }}>Tap one to go on.</Text>
            <CategoryTiles
              inset={32}
              small
              options={
                isAdmin
                  ? CATEGORIES.filter((c) => c.key === 'personal') // admin raises only personal expenses
                  : fixedEvent
                  ? CATEGORIES.filter((c) => c.key === 'event')
                  : fixedCrop
                  ? CATEGORIES.filter((c) => c.key === 'farm')
                  : CATEGORIES.filter((c) => c.key !== 'event' || openEvents.length)
              }
              value={f.category}
              onChange={pickCategory}
            />
          </>
        ) : null}

        {step === 2 ? (
          <>
            {catPill}
            {fixedEvent || fixedCrop ? (
              <View style={[ui.row, { backgroundColor: colors.primaryLight, padding: 12, borderRadius: 14, marginBottom: 12 }]}>
                <Ionicons name={fixedEvent ? typeIcon(fixedEvent) : 'leaf'} size={18} color={colors.primaryDark} style={{ marginRight: 8 }} />
                <Text style={{ color: colors.primaryDark, fontWeight: '700', flex: 1 }}>
                  {fixedEvent ? `Event: ${fixedEvent.name}` : `Crop: ${fixedCrop.cropName} · ${fixedCrop.farmName} (${fixedCrop.farmCode})`}
                </Text>
              </View>
            ) : null}
            {isSup && normalUsers.length ? (
              <Select
                label="Request for"
                value={forUserId}
                options={[{ key: '__me', label: 'Myself', icon: 'person-circle-outline' }, ...normalUsers.map((u) => ({ key: u.id, label: u.name, icon: 'person-outline', sub: 'Raise on their behalf' }))]}
                onChange={setForUserId}
              />
            ) : null}
            {f.category === 'personal' && !fixedEvent && openEvents.length ? (
              <Select
                label="Link to an event (optional)"
                value={f.event ? f.event.id : '__none'}
                options={[{ key: '__none', label: 'No event', icon: 'remove-circle-outline' }, ...openEvents.map((e) => ({ key: e.id, label: e.name, icon: typeIcon(e), sub: e.date ? fmtDate(e.date) : undefined }))]}
                onChange={(k) => set('event')(k === '__none' ? null : openEvents.find((e) => e.id === k))}
              />
            ) : null}
            {f.category === 'event' && !fixedEvent ? (
              <>
                <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 12 }}>Active events. Tap one — moves on by itself.</Text>
                <EventTiles
                  events={openEvents}
                  value={f.event ? f.event.id : null}
                  onPick={(e) => {
                    set('event')(e);
                    toAmount();
                  }}
                />
              </>
            ) : null}
            <ExpenseTypeFields key={f.category} f={f} setF={setF} onPicked={toAmount} crops={activeCrops} fixedCrop={fixedCrop} />
          </>
        ) : null}

        {step === 3 ? (
          <>
            {catPill}
            {cfg.subtitle ? <Text style={{ color: colors.muted, marginBottom: 12 }}>{cfg.subtitle}</Text> : null}
            {useFertTiles ? (
              <>
                {f.sections[0].crop ? (
                  <View style={[ui.row, { alignSelf: 'flex-start', backgroundColor: colors.primaryLight, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5, marginBottom: 12 }]}>
                    <Ionicons name="leaf" size={13} color={colors.primaryDark} style={{ marginRight: 6 }} />
                    <Text style={{ color: colors.primaryDark, fontWeight: '700', fontSize: 12 }}>
                      {f.sections[0].crop.cropName} · {f.sections[0].crop.farmName}
                    </Text>
                  </View>
                ) : null}
                {cfg.mode === 'pumps' ? (
                  <>
                    <PumpTiles options={itemOptions} lines={f.sections[0].lines} onChange={setLines} />
                    <Input label="Estimated amount (₹, optional)" value={f.manualTotal} onChangeText={set('manualTotal')} keyboardType="decimal-pad" placeholder="leave blank if not known" />
                  </>
                ) : cfg.mode === 'labour' ? (
                  <LabourCards works={itemOptions} lines={f.sections[0].lines} onChange={setLines} />
                ) : (
                  <FertTiles
                    options={itemOptions}
                    lines={f.sections[0].lines}
                    onChange={setLines}
                    icon={isFertilizer ? 'flask' : f.subType === 'tilling' ? 'construct' : 'cube'}
                    defaultUnit={isFertilizer ? 'Bag' : f.subType === 'tilling' ? 'Acre' : 'Nos'}
                    word={itemWord}
                    listName={cfg.title}
                  />
                )}
                <TouchableOpacity onPress={() => setFertDetailed(true)} style={{ alignSelf: 'flex-start', marginBottom: 8 }}>
                  <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 13 }}>Something not listed, or more than one crop? Use detailed entry</Text>
                </TouchableOpacity>
              </>
            ) : null}
            {!useFertTiles && canChooseEntry ? <Chips options={ENTRY_STYLES} value={entry} onChange={changeEntry} scroll={false} /> : null}
            {useFertTiles ? null : (
            <LineItems
              sections={f.sections}
              onChange={(sections) => setF((s) => ({ ...s, sections }))}
              itemOptions={itemOptions}
              itemWord={itemWord}
              mode={mode}
              entry={canChooseEntry ? entry : 'qty'}
              units={cfg.units || typeLists.units}
              manualTotal={f.manualTotal}
              onManualTotal={set('manualTotal')}
              crops={activeCrops}
              showCrops={f.category === 'farm'}
              lockFirstCrop={!!fixedCrop}
            />
            )}
            <View style={[ui.row, { backgroundColor: colors.primary, borderRadius: 20, paddingHorizontal: 18, paddingVertical: 16, marginTop: 4, marginBottom: 8, justifyContent: 'space-between' }]}>
              <Text style={{ color: '#D6F0E4', fontSize: 14 }}>Total</Text>
              <Text style={{ color: '#fff', fontSize: 26, fontWeight: '800' }}>{totalText}</Text>
            </View>
          </>
        ) : null}

        {step === 4 ? (
          <>
            {catPill}
            <View style={ui.card}>
              <Select
                label="Vendor (optional)"
                value={f.vendor ? f.vendor.id : '__none'}
                options={[{ key: '__none', label: 'No vendor', icon: 'remove-circle-outline' }, ...vendorOptions]}
                onChange={(k) => set('vendor')(k === '__none' ? null : (vendors || []).find((v) => v.id === k))}
                placeholder="Select vendor"
                searchable
                emptyText="No vendors for this category yet. Ask the admin to onboard one."
              />
              <DateField label="Expense date" value={f.expenseDate} onChange={set('expenseDate')} />
              <Input label="Title (optional)" value={f.title} onChangeText={set('title')} placeholder="Leave blank to use the item names" />
              <Input label="Details (optional)" value={f.description} onChangeText={set('description')} multiline />
            </View>
          </>
        ) : null}

        {step === 5 ? (
          <>
            {catPill}
            <View style={ui.card}>
              <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 10 }}>
                Bill / quotation <Text style={{ color: colors.muted, fontWeight: '500', fontSize: 12 }}>· optional, photo or PDF</Text>
              </Text>
              <BillPicker onPicked={(file) => setBills((b) => [...b, file])} busy={busy} />
              {bills.length ? <BillGallery bills={bills} onRemove={(file) => setBills((b) => b.filter((x) => x !== file))} /> : null}
            </View>
            {isAdmin ? (
              <View style={ui.card}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 10 }}>Payment</Text>
                <Chips
                  options={[
                    { key: 'paid', label: 'Already paid', icon: 'checkmark-done-outline' },
                    { key: 'assign', label: 'Send to supervisor', icon: 'person-outline' },
                  ]}
                  value={how}
                  onChange={setHow}
                  scroll={false}
                />
                {how === 'paid' ? (
                  <Chips options={PAYMENT_MODES.map((m) => ({ key: m, label: m }))} value={payMode} onChange={setPayMode} scroll={false} />
                ) : (
                  <Select
                    label="Supervisor"
                    value={supId}
                    options={supervisors.map((x) => ({ key: x.id, label: x.name, icon: 'person-outline' }))}
                    onChange={setSupId}
                    emptyText="No active supervisors."
                  />
                )}
              </View>
            ) : isSup ? (
              <View style={ui.card}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 10 }}>Payment</Text>
                <Chips
                  options={[
                    { key: 'no', label: 'Not paid yet', icon: 'time-outline' },
                    { key: 'yes', label: 'I already paid', icon: 'checkmark-done-outline' },
                  ]}
                  value={supPaid ? 'yes' : 'no'}
                  onChange={(k) => setSupPaid(k === 'yes')}
                  scroll={false}
                />
                {supPaid ? (
                  <>
                    <Input label="Amount paid (₹)" value={payAmt} onChangeText={setPayAmt} keyboardType="decimal-pad" placeholder={total > 0 ? String(total) : 'Amount'} />
                    <Chips options={PAYMENT_MODES.map((m) => ({ key: m, label: m }))} value={payMode} onChange={setPayMode} scroll={false} />
                    <Input label="UTR / transaction no. (optional)" value={payRef} onChangeText={setPayRef} />
                    <Text style={{ color: colors.muted, fontSize: 12 }}>
                      It goes to the admin as "Paid · review". After review, the admin settles it from your advance or later in Settlements.
                    </Text>
                  </>
                ) : null}
              </View>
            ) : null}
          </>
        ) : null}

        {step === 6 ? (
          <>
            <View style={{ backgroundColor: cat.color, borderRadius: 22, padding: 18, marginBottom: 12, overflow: 'hidden' }}>
              <View style={{ position: 'absolute', right: -30, top: -40, width: 130, height: 130, borderRadius: 65, backgroundColor: 'rgba(255,255,255,0.12)' }} />
              <View style={ui.row}>
                <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center', marginRight: 8 }}>
                  <Ionicons name={cat.icon} size={17} color="#fff" />
                </View>
                <Text style={{ color: '#fff', fontWeight: '600', flex: 1 }} numberOfLines={1}>
                  {cat.label}
                  {f.subTypeLabel ? ` · ${f.subTypeLabel}` : ''}
                </Text>
              </View>
              <Text style={{ color: '#fff', fontSize: 32, fontWeight: '800', marginTop: 8 }}>{totalText}</Text>
              <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 13 }} numberOfLines={1}>
                {[f.title.trim() || [...new Set(items.map((i) => i.itemName).filter(Boolean))].join(', '), f.vendor ? f.vendor.name : null].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <View style={[ui.card, { paddingVertical: 4 }]}>
              <ReviewLine
                n={3}
                label="Items"
                value={items.length ? `${items[0].itemName || 'Item'}${items[0].quantity && items[0].rate ? ` · ${items[0].quantity}${items[0].unit ? ' ' + items[0].unit : ''} × ${money(items[0].rate)}` : items[0].amount ? ` · ${money(items[0].amount)}` : ''}` : totalText}
                sub={items.length > 1 ? `+ ${items.length - 1} more` : null}
              />
              <ReviewLine n={4} label="Date" value={fmtDate(f.expenseDate)} />
              {f.vendor ? <ReviewLine n={4} label="Vendor" value={f.vendor.name} /> : null}
              {event ? <ReviewLine n={2} label="Event" value={event.name} /> : null}
              <ReviewLine n={2} label="For" value={forName} />
              {f.description ? <ReviewLine n={4} label="Details" value={f.description} /> : null}
              <ReviewLine n={5} label="Bill" value={bills.length ? `${bills.length} file${bills.length === 1 ? '' : 's'}` : 'None'} last={!isAdmin && !isSup} />
              {isSup ? <ReviewLine n={5} label="Payment" value={supPaid ? `Paid ${money(Number(payAmt) > 0 ? Number(payAmt) : total)} · ${payMode}` : 'Not paid yet'} last={!isAdmin} /> : null}
              {isAdmin ? <ReviewLine n={5} label="Payment" value={how === 'paid' ? `Paid · ${payMode}` : `Supervisor: ${(supervisors.find((x) => x.id === supId) || {}).name || '—'}`} last /> : null}
            </View>
            <Text style={{ textAlign: 'center', color: colors.muted, fontSize: 12 }}>Tap any line to change it</Text>
          </>
        ) : null}
      </Screen>
    </View>
  );
}
