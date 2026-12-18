import React, { useEffect, useState } from 'react';
import { Text, Alert } from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { useExpense, useVendors, useCrops, useEvent } from '../../hooks';
import { editExpense, isDuplicateError } from '../../services/db';
import { Screen, Section, Input, Button, Loader, Empty, Chips } from '../../components/ui';
import Select from '../../components/Select';
import DateField from '../../components/DateField';
import LineItems from '../../components/LineItems';
import { useTypeLists, itemConfig } from '../../components/ExpenseTypeFields';
import { colors, ENTRY_STYLES } from '../../theme';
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

// Admin / supervisor: correct an expense request (details, vendor, items & amount)
export default function EditExpense({ route, navigation }) {
  const { id } = route.params;
  const { profile } = useAuth();
  const e = useExpense(id);
  const vendors = useVendors();
  const crops = useCrops();
  const lists = useTypeLists();
  const ev = useEvent(e ? e.eventId : null);
  const [f, setF] = useState(null);
  const [entry, setEntry] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (e && crops && !f) {
      setF({
        title: e.title,
        description: e.description || '',
        expenseDate: e.expenseDate,
        vendorId: e.vendorId || '__none',
        manualTotal: e.amount ? String(e.amount) : '',
        sections: toSections(e, crops),
      });
      // saved lines without quantity were entered as "rate & amount" or "amount only"
      const its = Array.isArray(e.items) ? e.items.filter((i) => !i.workName && !i.pumps) : [];
      setEntry(its.length && its.every((i) => !i.quantity && Number(i.amount) > 0) ? (its.some((i) => i.rate) ? 'rate' : 'amount') : 'qty');
    }
  }, [e, crops, f]);

  if (e === null || !vendors || !crops || (e && !f)) return <Loader />;
  if (e === false) return <Screen><Empty text="Expense not found." /></Screen>;

  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v }));
  const isFertilizer = e.category === 'farm' && e.subType === 'fertilizer';
  // Requests made before "Expense for" existed keep the older item lines
  const legacy = (e.category === 'home' || e.category === 'other') && !e.subType && Array.isArray(e.items) && e.items.length;
  const cfg = legacy ? { mode: 'item', options: lists.expenseItems[e.category] || [], word: 'item', title: 'Items' } : itemConfig(e.category, e.subType, lists, { eventType: ev ? ev.type : null });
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
    .filter((v) => v.id === e.vendorId || (v.active && (e.category === 'event' || (v.categories || []).includes(e.category))))
    .map((v) => ({ key: v.id, label: v.name, sub: v.phone || '', icon: 'storefront-outline' }));
  vendorOptions.unshift({ key: '__none', label: 'No vendor', icon: 'remove-circle-outline' });

  const save = async () => {
    if (!f.title.trim()) return Alert.alert('Title', 'Enter a title.');
    const err = sectionsError(f.sections, { itemWord, mode, manualTotal: f.manualTotal });
    if (err) return Alert.alert('Missing detail', err);
    const items = flattenItems(f.sections, mode);
    const vendor = f.vendorId === '__none' ? null : vendors.find((v) => v.id === f.vendorId) || null;
    setBusy(true);
    try {
      await editExpense(e, profile, {
        title: f.title,
        description: f.description,
        expenseDate: f.expenseDate,
        vendor,
        items,
        amount: total,
        crops: e.category === 'farm' ? uniqueCrops(f.sections) : [],
        fertilizerName: isFertilizer ? [...new Set(items.map((i) => i.itemName))].join(', ') : e.fertilizerName || null,
      });
      navigation.goBack();
    } catch (err2) {
      Alert.alert(isDuplicateError(err2) ? 'Expense already exists' : 'Error', isDuplicateError(err2) ? err2.message.replace('It was not created.', 'Your changes were not saved.') : err2.message);
      setBusy(false);
    }
  };

  return (
    <Screen
      narrow
      footer={
        <Button title={`Save · ${!total && (cfg.mode === 'pumps' || cfg.mode === 'text') ? 'amount as per bill' : money(total)}`} icon="checkmark" loading={busy} onPress={save} />
      }
    >
      <Text style={{ color: colors.muted, marginBottom: 12 }}>
        {catLabel(e)} · requested by {e.requestedByName}. Changes are saved to the request's timeline.
      </Text>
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
          showCrops={e.category === 'farm'}
        />
      </Section>
    </Screen>
  );
}
