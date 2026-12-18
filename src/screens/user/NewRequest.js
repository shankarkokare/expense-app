import React, { useEffect, useState } from 'react';
import { View, Text, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useVendors, useExpenses, useEvents, useUsers, useCrops } from '../../hooks';
import { createExpense, createAdminExpense, uploadBill, resendWhatsApp, isDuplicateError } from '../../services/db';
import { BillPicker, BillGallery } from '../../components/Bills';
import ExpenseTypeFields, { useTypeLists, itemConfig, typeFieldsError, clearTypeFields } from '../../components/ExpenseTypeFields';
import LineItems from '../../components/LineItems';
import { blankSection, blankLine, computeTotal, sectionsError, flattenItems, uniqueCrops, autoTitle } from '../../utils/lineItems';
import { Screen, Section, Input, Button, Chips, Label, styles as ui } from '../../components/ui';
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
  const [entry, setEntry] = useState('qty'); // item lines: qty × rate / rate & amount / amount only
  const [bills, setBills] = useState([]); // local files, uploaded on submit
  const [progress, setProgress] = useState('');
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v }));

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
    setF((s) => ({ ...s, manualTotal: '', sections: s.sections.map((sec) => ({ ...sec, lines: [blankLine()] })) }));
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

  // Child names used before, for one-tap selection
  const childNames = [...new Set((myExpenses || []).map((e) => e.childName).filter(Boolean))].slice(0, 8);

  const submit = async () => {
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
      const okMsg = isAdmin
        ? how === 'paid'
          ? 'Expense added.'
          : 'Expense added and sent to the supervisor.'
        : 'Your request has been sent to the admin for approval.';
      Alert.alert('Submitted', failed ? `${okMsg} But ${failed} bill(s) failed to upload. Open the expense to try again.` : okMsg);
      if (navigation.canGoBack()) navigation.goBack();
      else navigation.navigate('Main', { screen: 'Home' });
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

  return (
    <Screen
      narrow
      footer={
        <View style={[ui.row, { justifyContent: 'space-between' }]}>
          <View>
            <Text style={{ color: colors.muted, fontSize: 12 }}>Total</Text>
            <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text }}>{!total && (cfg.mode === 'pumps' || cfg.mode === 'text') ? 'As per bill' : money(total)}</Text>
          </View>
          <Button
            title={busy && progress ? progress : isAdmin ? 'Add Personal Expense' : 'Submit'}
            icon="send"
            onPress={submit}
            loading={busy && !progress}
            disabled={busy}
            style={{ minWidth: 150 }}
          />
        </View>
      }
    >
      {fixedEvent ? (
        <View style={[ui.row, { backgroundColor: colors.primaryLight, padding: 12, borderRadius: 12, marginBottom: 12 }]}>
          <Ionicons name={typeIcon(fixedEvent)} size={18} color={colors.primaryDark} style={{ marginRight: 8 }} />
          <Text style={{ color: colors.primaryDark, fontWeight: '700' }}>Event: {fixedEvent.name}</Text>
        </View>
      ) : null}
      {fixedCrop ? (
        <View style={[ui.row, { backgroundColor: colors.primaryLight, padding: 12, borderRadius: 12, marginBottom: 12 }]}>
          <Ionicons name="leaf" size={18} color={colors.primaryDark} style={{ marginRight: 8 }} />
          <Text style={{ color: colors.primaryDark, fontWeight: '700', flex: 1 }}>
            Crop: {fixedCrop.cropName} · {fixedCrop.farmName} ({fixedCrop.farmCode})
          </Text>
        </View>
      ) : null}

      {/* summary of what is being raised */}
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: catOf(f.category).color, borderRadius: 22, padding: 16, marginBottom: 14, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', right: -26, top: -30, width: 110, height: 110, borderRadius: 55, backgroundColor: 'rgba(255,255,255,0.14)' }} />
        <View style={{ width: 46, height: 46, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
          <Ionicons name={catOf(f.category).icon} size={24} color="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 12, fontWeight: '600' }}>{isAdmin ? 'New expense' : 'New request'}</Text>
          <Text style={{ color: '#fff', fontSize: 18, fontWeight: '800' }} numberOfLines={1}>
            {catOf(f.category).label}
            {f.subTypeLabel ? ` · ${f.subTypeLabel}` : ''}
          </Text>
        </View>
        <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800' }}>{total > 0 ? money(total) : ''}</Text>
      </View>

      <Section step="1" icon="apps" title="What is it for?" color={catOf(f.category).color}>
        {isSup && normalUsers.length ? (
          <Select
            label="Request for"
            value={forUserId}
            options={[{ key: '__me', label: 'Myself', icon: 'person-circle-outline' }, ...normalUsers.map((u) => ({ key: u.id, label: u.name, icon: 'person-outline', sub: 'Raise on their behalf' }))]}
            onChange={setForUserId}
          />
        ) : null}
        <Label>Expense type</Label>
        <CategoryTiles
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
          onChange={changeCategory}
        />
        {f.category === 'personal' && !fixedEvent && openEvents.length ? (
          <Select
            label="Link to an event (optional)"
            value={f.event ? f.event.id : '__none'}
            options={[{ key: '__none', label: 'No event', icon: 'remove-circle-outline' }, ...openEvents.map((e) => ({ key: e.id, label: e.name, icon: typeIcon(e), sub: e.date ? fmtDate(e.date) : undefined }))]}
            onChange={(k) => set('event')(k === '__none' ? null : openEvents.find((e) => e.id === k))}
          />
        ) : null}
        {f.category === 'event' && !fixedEvent ? (
          <Select
            label="Event *"
            value={f.event ? f.event.id : null}
            options={openEvents.map((e) => ({ key: e.id, label: e.name, icon: typeIcon(e), sub: e.date ? fmtDate(e.date) : undefined }))}
            onChange={(k) => set('event')(openEvents.find((e) => e.id === k))}
            placeholder="Select event"
            emptyText="No events you can add expenses to."
          />
        ) : null}
        <ExpenseTypeFields f={f} setF={setF} />
      </Section>

      <Section step="2" icon="list" color="#2D6CDF" title={cfg.title} subtitle={cfg.subtitle || 'Quantity × rate is calculated for you. Or just enter the amount.'}>
        {canChooseEntry ? <Chips options={ENTRY_STYLES} value={entry} onChange={changeEntry} scroll={false} /> : null}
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
      </Section>

      <Section step="3" icon="storefront" color="#7B4DD6" title="Vendor & details">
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
      </Section>

      {isAdmin ? (
        <Section step="4" icon="cash" color="#00897B" title="Payment">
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
        </Section>
      ) : null}

      <Section step={isAdmin ? '5' : '4'} icon="camera" color="#F57C00" title="Bills / quotation" subtitle="Optional: photo or PDF">
        <BillPicker onPicked={(file) => setBills((b) => [...b, file])} busy={busy} />
        {bills.length ? <BillGallery bills={bills} onRemove={(file) => setBills((b) => b.filter((x) => x !== file))} /> : null}
      </Section>
    </Screen>
  );
}
