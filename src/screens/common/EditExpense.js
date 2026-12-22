import React, { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { Text } from '../../i18n/Text';
import { useAuth } from '../../context/AuthContext';
import { useExpense, useVendors, useCrops, useEvent, useEvents } from '../../hooks';
import { applyExpenseEdit, requestExpenseEdit, DIRECT_EDIT, isDuplicateError } from '../../services/db';
import { Screen, Section, Input, Button, Loader, Empty, Chips } from '../../components/ui';
import Select from '../../components/Select';
import DateField from '../../components/DateField';
import LineItems from '../../components/LineItems';
import ExpenseTypeFields, { useTypeLists, itemConfig, typeFieldsError, clearTypeFields } from '../../components/ExpenseTypeFields';
import { colors, ENTRY_STYLES, CATEGORIES } from '../../theme';
import { money, catLabel } from '../../utils/format';
import { blankSection, blankLine, newKey, computeTotal, sectionsError, flattenItems, uniqueCrops } from '../../utils/lineItems';

// Turn saved line items back into editable sections (grouped by crop)
function toSections(e, crops) {
  if (!Array.isArray(e.items) || !e.items.length) {
    const crop = e.cropId ? crops.find((c) => c.id === e.cropId) || null : null;
    return [{ key: newKey(), crop, lines: [{ ...blankLine(), itemName: e.title, amount: String(e.amount) }] }];
  }
  const out = [];
  e.items.forEach((it) => {
    let sec = out.find((s) => (s.crop ? s.crop.id : null) === (it.cropId || null));
    if (!sec) {
      const crop = it.cropId
        ? crops.find((c) => c.id === it.cropId) || { id: it.cropId, cropName: it.cropName, farmId: it.farmId, farmName: (it.farmName || '').replace(/ \(.*\)$/, ''), farmCode: ((it.farmName || '').match(/\((.*)\)$/) || [])[1] || '' }
        : null;
      sec = { key: newKey(), crop, lines: [] };
      out.push(sec);
    }
    sec.lines.push({ key: newKey(), itemId: it.itemId || null, itemName: it.itemName, qty: it.quantity ? String(it.quantity) : '', unit: it.unit || '', rate: it.rate ? String(it.rate) : '', amount: it.amount ? String(it.amount) : '', workId: it.workId || null, workName: it.workName || '', pumps: it.pumps ? String(it.pumps) : '', mlPerPump: it.mlPerPump ? String(it.mlPerPump) : '' });
  });
  return out;
}

// Edit everything. Admin: saved at once. Requester / supervisor: saved at once until approved, then sent to the admin as an edit request.
export default function EditExpense({ route, navigation }) {
  const { id } = route.params;
  const { profile } = useAuth();
  const e = useExpense(id);
  const vendors = useVendors();
  const crops = useCrops();
  const lists = useTypeLists();
  const ev = useEvent(e ? e.eventId : null);
  const isAdmin = profile.role === 'admin';
  const events = useEvents(profile);
  const [typeOpen, setTypeOpen] = useState(false);
  const [f, setF] = useState(null);
  const [entry, setEntry] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (e && crops && !f) {
      // continue my own pending edit request, if there is one
      const mine = e.editRequest && e.editRequest.by === profile.id && !isAdmin ? e.editRequest.data : null;
      const src = mine ? { ...e, ...mine, vendorId: mine.vendor ? mine.vendor.id : null, vendorName: mine.vendor ? mine.vendor.name : 'No vendor', ...(mine.typeChanged ? { eventId: mine.event ? mine.event.id : null, eventName: mine.event ? mine.event.name : null } : {}) } : e;
      setF({
        title: src.title,
        description: src.description || '',
        expenseDate: src.expenseDate,
        vendorId: src.vendorId || '__none',
        manualTotal: src.amount ? String(src.amount) : '',
        sections: toSections(src, crops),
        // expense type
        category: src.category,
        subType: src.subType || null,
        subTypeLabel: src.subTypeLabel || null,
        childId: src.childId || null,
        childName: src.childName || '',
        personId: src.personId || null,
        personName: src.personName || '',
        fertilizerId: src.fertilizerId || null,
        fertilizerName: src.fertilizerName || null,
        event: src.eventId ? { id: src.eventId, name: src.eventName, expenseViewers: e.eventViewers || [] } : null,
        typeChanged: !!(mine && mine.typeChanged),
      });
      // saved lines without quantity were entered as "rate & amount" or "amount only"
      const its = Array.isArray(e.items) ? e.items.filter((i) => !i.workName && !i.pumps) : [];
      setEntry(its.length && its.every((i) => !i.quantity && Number(i.amount) > 0) ? (its.some((i) => i.rate) ? 'rate' : 'amount') : 'qty');
    }
  }, [e, crops, f]);

  if (e === null || !vendors || !crops || (e && !f)) return <Loader />;
  if (e === false) return <Screen><Empty text="Expense not found." /></Screen>;

  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v }));
  const cat = f.category;
  const isFertilizer = cat === 'farm' && f.subType === 'fertilizer';
  const direct = isAdmin || DIRECT_EDIT.includes(e.status);
  const openEvents = (events || []).filter((x) => x.status === 'active' || x.id === e.eventId);
  const changeCat = (c) => setF((s) => ({ ...s, ...clearTypeFields, category: c, event: c === 'event' || c === 'personal' ? s.event : null, typeChanged: true, sections: [{ ...blankSection(null), lines: [{ ...blankLine(), itemName: s.title, amount: String(computeTotal(s.sections, 'item', s.manualTotal) || '') }] }] }));
  const setType = (fn) => setF((s) => ({ ...(typeof fn === 'function' ? fn(s) : fn), typeChanged: true }));
  // Requests made before "Expense for" existed keep the older item lines
  const legacy = !f.typeChanged && (cat === 'home' || cat === 'other') && !f.subType && Array.isArray(e.items) && e.items.length;
  const cfg = legacy ? { mode: 'item', options: lists.expenseItems[cat] || [], word: 'item', title: 'Items' } : itemConfig(cat, f.subType === '__other' ? null : f.subType, lists, { eventType: ev ? ev.type : null });
  const itemOptions = cfg.options;
  const itemWord = cfg.word;
  const canChooseEntry = ['item', 'goods', 'goodsQty'].includes(cfg.mode);
  const mode = canChooseEntry && entry && entry !== 'qty' ? 'item' : cfg.mode;
  const changeEntry = (k) => {
    setEntry(k);
    setF((s) => ({ ...s, sections: s.sections.map((sec) => ({ ...sec, lines: sec.lines.map((l) => ({ ...l, qty: '', ...(k === 'amount' ? { rate: '' } : {}) })) })) }));
  };
  const total = computeTotal(f.sections, mode, f.manualTotal);
  const activeCrops = crops.filter((c) => c.status === 'active');
  const vendorOptions = vendors
    .filter((v) => v.id === e.vendorId || (v.active && (cat === 'event' || (v.categories || []).includes(cat))))
    .map((v) => ({ key: v.id, label: v.name, sub: v.phone || '', icon: 'storefront-outline' }));
  vendorOptions.unshift({ key: '__none', label: 'No vendor', icon: 'remove-circle-outline' });

  const save = async () => {
    if (!f.title.trim()) return Alert.alert('Title', 'Enter a title.');
    if (f.typeChanged) {
      if (cat === 'event' && !f.event) return Alert.alert('Event', 'Choose the event.');
      const terr = typeFieldsError(f, lists);
      if (terr) return Alert.alert('Missing detail', terr);
    }
    const err = sectionsError(f.sections, { itemWord, mode, manualTotal: f.manualTotal });
    if (err) return Alert.alert('Missing detail', err);
    const items = flattenItems(f.sections, mode);
    const vendor = f.vendorId === '__none' ? null : vendors.find((v) => v.id === f.vendorId) || (f.vendorId === e.vendorId && e.vendorId ? { id: e.vendorId, name: e.vendorName } : null);
    const d = {
      title: f.title,
      description: f.description,
      expenseDate: f.expenseDate,
      vendor,
      items,
      amount: total,
      crops: cat === 'farm' ? uniqueCrops(f.sections) : [],
      fertilizerName: isFertilizer ? [...new Set(items.map((i) => i.itemName))].join(', ') : f.fertilizerName || null,
      typeChanged: f.typeChanged,
      category: cat,
      subType: f.subType === '__other' ? null : f.subType,
      subTypeLabel: f.subTypeLabel,
      childId: f.childId,
      childName: f.childName,
      personId: f.personId,
      personName: f.personName,
      fertilizerId: f.fertilizerId,
      event: f.event,
    };
    setBusy(true);
    try {
      if (direct) {
        await applyExpenseEdit(e, profile, d);
        navigation.goBack();
      } else {
        const ch = await requestExpenseEdit(e, profile, d);
        Alert.alert('Sent to admin', `Your change (${ch.length} item${ch.length === 1 ? '' : 's'}) waits for the admin to approve. You can change it again until then.`, [{ text: 'OK', onPress: () => navigation.goBack() }]);
      }
    } catch (err2) {
      Alert.alert(isDuplicateError(err2) ? 'Expense already exists' : 'Could not save', isDuplicateError(err2) ? err2.message.replace('It was not created.', 'Your changes were not saved.') : err2.message);
      setBusy(false);
    }
  };

  return (
    <Screen
      narrow
      footer={
        <Button title={`${direct ? 'Save' : 'Send to admin'} · ${!total && (cfg.mode === 'pumps' || cfg.mode === 'text') ? 'amount as per bill' : money(total)}`} icon={direct ? 'checkmark' : 'send'} loading={busy} onPress={save} />
      }
    >
      <Text style={{ color: colors.muted, marginBottom: 8 }}>
        {catLabel(e)} · requested by {e.requestedByName}. Changes are saved to the request's timeline.
      </Text>
      {!direct ? (
        <View style={{ backgroundColor: '#FFF3E0', borderRadius: 12, padding: 10, marginBottom: 12 }}>
          <Text style={{ color: '#E65100', fontWeight: '700' }}>This expense is already approved, so your change goes to the admin for approval. You can change it again until the admin decides.</Text>
        </View>
      ) : null}
      <Section step="0" title="Expense type" subtitle={f.typeChanged ? 'Changed' : catLabel({ ...e, category: cat, subTypeLabel: f.subTypeLabel, childName: f.childName, personName: f.personName })}>
        {typeOpen ? (
          <>
            <Chips options={CATEGORIES} value={cat} onChange={changeCat} scroll={false} />
            {cat === 'event' || cat === 'personal' ? (
              <Select
                label={cat === 'event' ? 'Event *' : 'Link to an event (optional)'}
                value={f.event ? f.event.id : null}
                options={[...(cat === 'personal' ? [{ key: '__none', label: 'No event', icon: 'remove-circle-outline' }] : []), ...openEvents.map((x) => ({ key: x.id, label: x.name, icon: 'calendar-outline' }))]}
                onChange={(k) => setF((s) => ({ ...s, event: k === '__none' ? null : openEvents.find((x) => x.id === k), typeChanged: true }))}
                placeholder="Select event"
                emptyText="No active events."
              />
            ) : null}
            <ExpenseTypeFields key={cat} f={f} setF={setType} />
          </>
        ) : (
          <Button small variant="light" icon="swap-horizontal-outline" title="Change type, event or expense-for" onPress={() => setTypeOpen(true)} />
        )}
      </Section>
      <Section step="1" title="Details">
        <Input label="Title" value={f.title} onChangeText={set('title')} />
        <Select label="Vendor (optional)" value={f.vendorId} options={vendorOptions} onChange={set('vendorId')} searchable />
        <DateField label="Expense date" value={f.expenseDate} onChange={set('expenseDate')} />
        <Input label="Details" value={f.description} onChangeText={set('description')} multiline />
      </Section>
      <Section step="2" title={cfg.title} subtitle="Change quantities, rates or amounts">
        {canChooseEntry ? <Chips options={ENTRY_STYLES} value={entry || 'qty'} onChange={changeEntry} scroll={false} /> : null}
        <LineItems
          sections={f.sections}
          onChange={(sections) => setF((s) => ({ ...s, sections }))}
          itemOptions={itemOptions}
          itemWord={itemWord}
          mode={mode}
          entry={canChooseEntry ? entry || 'qty' : 'qty'}
          units={cfg.units || lists.units}
          manualTotal={f.manualTotal}
          onManualTotal={set('manualTotal')}
          crops={activeCrops}
          showCrops={cat === 'farm'}
        />
      </Section>
    </Screen>
  );
}
