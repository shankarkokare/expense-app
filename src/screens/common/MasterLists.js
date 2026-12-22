import React, { useState } from 'react';
import { View, Alert, TouchableOpacity, Modal, KeyboardAvoidingView, Platform, ScrollView, Pressable } from 'react-native';
import { Text } from '../../i18n/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useMasterItems } from '../../hooks';
import { addMasterItem, setMasterItemActive, updateMasterItem, deleteMasterItem } from '../../services/db';
import Select from '../../components/Select';
import { Screen, Card, Chips, Input, Button, Loader, useLayout, styles as ui } from '../../components/ui';
import { colors, MASTER_LISTS, FARM_TYPES_DEFAULT, FUND_TYPES_DEFAULT, CATEGORIES, UNITS_DEFAULT, ITEM_FIELDS, EVENT_TYPES, guessItemFields } from '../../theme';

// Admin & supervisor: manage the dropdown options used in expense requests
function ListCard({ listKey, items, profile, onBack }) {
  const insets = useSafeAreaInsets();
  const [sheet, setSheet] = useState(false); // the "add" pop-up
  const meta = MASTER_LISTS[listKey];
  const canEdit = meta.editors.includes(profile.role);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [cat, setCat] = useState('home'); // expense items are kept per category
  const [rate, setRate] = useState(''); // fertilizer default rate
  const [unit, setUnit] = useState('Bag');
  const [fields, setFields] = useState(null); // expense item: how it's entered
  const [editId, setEditId] = useState(null);
  const [editRate, setEditRate] = useState('');
  const [editUnit, setEditUnit] = useState('');
  const isFert = listKey === 'fertilizer';
  const isExpItem = listKey === 'expenseItem';
  const isPerson = listKey === 'person';
  const isShareName = listKey === 'shareName'; // NSE symbol for live prices
  const extraKey = isPerson ? 'upiId' : isShareName ? 'symbol' : null;
  const extraLabel = isPerson ? 'UPI ID' : 'NSE symbol (for live price)';
  const extraPh = isPerson ? 'e.g. 9876543210@ybl' : 'e.g. RELIANCE, TCS, INFY'
  const [upi, setUpi] = useState('');
  const [editUpi, setEditUpi] = useState('');
  const [evTypes, setEvTypes] = useState([]); // "Other" items: event types they belong to (optional)
  const [editEvId, setEditEvId] = useState(null);
  const [editEv, setEditEv] = useState([]);
  const forEvents = isExpItem && cat === 'other';
  const evLabel = (keys) => (keys || []).map((k) => (EVENT_TYPES.find((t) => t.key === k) || {}).label).filter(Boolean).join(', ');
  const units = [...UNITS_DEFAULT, ...items.filter((i) => i.list === 'unit' && i.active !== false && !UNITS_DEFAULT.some((d) => d.key.toLowerCase() === i.name.toLowerCase())).map((i) => ({ key: i.name, label: i.name }))];
  const builtIns =
    listKey === 'farmType'
      ? FARM_TYPES_DEFAULT
      : listKey === 'unit'
      ? UNITS_DEFAULT.map((u) => ({ ...u, icon: 'scale-outline' }))
      : listKey === 'fundType'
      ? FUND_TYPES_DEFAULT
      : [];

  const mine = items
    .filter((i) => i.list === listKey && (!meta.byCategory || i.category === cat))
    .sort((a, b) => a.name.localeCompare(b.name));
  const active = mine.filter((i) => i.active !== false);
  const hidden = mine.filter((i) => i.active === false);

  const add = async (again) => {
    const n = name.trim();
    if (!n) return;
    const all = [...mine.map((i) => i.name), ...builtIns.map((d) => d.label)];
    if (all.some((x) => x.toLowerCase() === n.toLowerCase())) return Alert.alert('Already exists', `"${n}" is already in the list.`);
    setBusy(true);
    try {
      const extra = {
        ...(meta.byCategory ? { category: cat, fields: fields || guessItemFields(n) } : {}),
        ...(isExpItem && cat === 'other' && evTypes.length ? { eventTypes: evTypes } : {}),
        ...(isFert ? { defaultRate: Number(rate) > 0 ? Number(rate) : null, unit } : {}),
        ...(extraKey && upi.trim() ? { [extraKey]: isShareName ? upi.trim().toUpperCase() : upi.trim() } : {}),
      };
      await addMasterItem(profile, listKey, n, extra);
      setName('');
      setRate('');
      setUpi('');
      setFields(null);
      setEvTypes([]);
      if (!again) setSheet(false);
    } catch (e) {
      Alert.alert('Error', e.message);
    } finally {
      setBusy(false);
    }
  };

  // admin and supervisors can add, change, hide and delete items in every list
  const isAdminUser = ['admin', 'supervisor'].includes(profile.role);
  const fail = (e) => Alert.alert('Error', e.message);
  const remove = (item) =>
    Alert.alert('Delete permanently?', `"${item.name}" will be deleted from the list. Expenses already saved keep the name.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deleteMasterItem(item.id).catch(fail) },
    ]);
  const toggle = (item) =>
    item.active === false
      ? Alert.alert(`"${item.name}"`, '', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Show again', onPress: () => setMasterItemActive(item.id, true).catch(fail) },
          ...(isAdminUser ? [{ text: 'Delete', style: 'destructive', onPress: () => remove(item) }] : []),
        ])
      : Alert.alert(`Remove "${item.name}"?`, isAdminUser ? 'Hide keeps it for later; Delete removes it for good.' : 'It will no longer appear in the dropdown.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Hide', onPress: () => setMasterItemActive(item.id, false).catch(fail) },
          ...(isAdminUser ? [{ text: 'Delete', style: 'destructive', onPress: () => remove(item) }] : []),
        ]);

  return (
    <Card style={{ padding: 16, flex: 1 }}>
      <View style={[ui.row, { marginBottom: 10 }]}>
        {onBack ? (
          <TouchableOpacity onPress={onBack} hitSlop={10} style={{ marginRight: 8 }}>
            <Ionicons name="chevron-back" size={22} color={colors.text} />
          </TouchableOpacity>
        ) : null}
        <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: listColor(listKey) + '1C', alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
          <Ionicons name={meta.icon} size={18} color={listColor(listKey)} />
        </View>
        <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text, flex: 1 }} numberOfLines={1}>
          {meta.title}
        </Text>
        {canEdit ? (
          <TouchableOpacity onPress={() => setSheet(true)} activeOpacity={0.85} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.primary, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 }}>
            <Ionicons name="add" size={16} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '800', marginLeft: 4 }}>Add</Text>
          </TouchableOpacity>
        ) : (
          <Text style={{ color: colors.muted, fontSize: 12 }}>Admin only</Text>
        )}
      </View>

      {meta.byCategory ? (
        <>
          <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 8 }}>Shown in the item dropdown when raising a request in this category.</Text>
          <Chips options={CATEGORIES.filter((c) => c.key !== 'event')} value={cat} onChange={setCat} scroll={false} />
        </>
      ) : null}
      {builtIns.length
        ? builtIns.map((d) => (
            <View key={d.key} style={[ui.row, { paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: colors.border }]}>
              <Ionicons name={d.icon} size={16} color={colors.muted} style={{ marginRight: 8 }} />
              <Text style={{ color: colors.text, flex: 1 }}>{d.label}</Text>
              <Text style={{ color: colors.muted, fontSize: 12 }}>built-in</Text>
            </View>
          ))
        : null}
      {active.map((i) => (
        <View key={i.id} style={[ui.row, { paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: colors.border }]}>
          <Ionicons name="pricetag-outline" size={16} color={colors.muted} style={{ marginRight: 8 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text }}>{i.name}</Text>
            {isFert ? (
              <Text style={{ color: colors.primaryDark, fontSize: 12 }}>{i.defaultRate ? `Default ₹${i.defaultRate} / ${i.unit || 'unit'}` : `No default rate${i.unit ? ' · ' + i.unit : ''}`}</Text>
            ) : null}
            {isPerson ? <Text style={{ color: colors.primaryDark, fontSize: 12 }}>{i.upiId ? `UPI: ${i.upiId}` : 'No UPI ID'}</Text> : null}
            {isShareName ? <Text style={{ color: colors.primaryDark, fontSize: 12 }}>{i.symbol ? `Symbol: ${i.symbol}` : 'No symbol (no live price)'}</Text> : null}
            {extraKey && editId === i.id ? (
              <View style={{ marginTop: 8 }}>
                <Input label={extraLabel} value={editUpi} onChangeText={setEditUpi} autoCapitalize={isShareName ? 'characters' : 'none'} placeholder={extraPh} />
                <View style={ui.row}>
                  <Button small title="Save" onPress={() => updateMasterItem(i.id, { [extraKey]: isShareName ? editUpi.trim().toUpperCase() : editUpi.trim() }).then(() => setEditId(null)).catch((e) => Alert.alert('Error', e.message))} style={{ marginRight: 8 }} />
                  <Button small variant="outline" title="Cancel" onPress={() => setEditId(null)} />
                </View>
              </View>
            ) : null}
            {isExpItem ? (
              <Text
                style={{ color: colors.primary, fontSize: 12 }}
                onPress={
                  canEdit
                    ? () => {
                        const cur = i.fields || guessItemFields(i.name);
                        const next = ITEM_FIELDS[(ITEM_FIELDS.findIndex((f) => f.key === cur) + 1) % ITEM_FIELDS.length];
                        updateMasterItem(i.id, { fields: next.key }).catch((e) => Alert.alert('Error', e.message));
                      }
                    : undefined
                }
              >
                {(ITEM_FIELDS.find((f) => f.key === (i.fields || guessItemFields(i.name))) || ITEM_FIELDS[0]).label}
                {canEdit ? '  (tap to change)' : ''}
              </Text>
            ) : null}
            {forEvents ? (
              <Text
                style={{ color: (i.eventTypes || []).length ? '#6A1B9A' : colors.muted, fontSize: 12 }}
                onPress={canEdit ? () => { setEditEvId(i.id); setEditEv(i.eventTypes || []); } : undefined}
              >
                {(i.eventTypes || []).length ? `Events: ${evLabel(i.eventTypes)}` : 'All events & other expenses'}
                {canEdit ? '  (tap to change)' : ''}
              </Text>
            ) : null}
            {forEvents && editEvId === i.id ? (
              <View style={{ marginTop: 6 }}>
                <Text style={{ color: colors.muted, fontSize: 12, marginBottom: 4 }}>Show only for these event types (none = all):</Text>
                <Chips options={EVENT_TYPES} value={editEv} onChange={setEditEv} multi scroll={false} />
                <View style={ui.row}>
                  <Button small title="Save" onPress={() => updateMasterItem(i.id, { eventTypes: editEv }).then(() => setEditEvId(null)).catch(fail)} style={{ marginRight: 8 }} />
                  <Button small variant="outline" title="Cancel" onPress={() => setEditEvId(null)} />
                </View>
              </View>
            ) : null}
            <Text style={{ color: colors.muted, fontSize: 11 }}>added by {i.createdByName}</Text>
            {isFert && editId === i.id ? (
              <View style={{ marginTop: 8 }}>
                <View style={ui.row}>
                  <View style={{ flex: 1, marginRight: 6 }}>
                    <Input label="Default rate (₹)" value={editRate} onChangeText={setEditRate} keyboardType="decimal-pad" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Select label="Unit" value={editUnit} options={units} onChange={setEditUnit} />
                  </View>
                </View>
                <View style={ui.row}>
                  <Button
                    small
                    title="Save"
                    onPress={() =>
                      updateMasterItem(i.id, { defaultRate: Number(editRate) > 0 ? Number(editRate) : null, unit: editUnit })
                        .then(() => setEditId(null))
                        .catch((e) => Alert.alert('Error', e.message))
                    }
                    style={{ marginRight: 8 }}
                  />
                  <Button small variant="outline" title="Cancel" onPress={() => setEditId(null)} />
                </View>
              </View>
            ) : null}
          </View>
          {canEdit && (isFert || extraKey) && editId !== i.id ? (
            <TouchableOpacity
              onPress={() => {
                setEditId(i.id);
                setEditUpi(i[extraKey] || '');
                setEditRate(i.defaultRate ? String(i.defaultRate) : '');
                setEditUnit(i.unit || 'Bag');
              }}
              hitSlop={10}
              style={{ marginRight: 14 }}
            >
              <Ionicons name="create-outline" size={18} color={colors.primary} />
            </TouchableOpacity>
          ) : null}
          {canEdit ? (
            <TouchableOpacity onPress={() => toggle(i)} hitSlop={10}>
              <Ionicons name="trash-outline" size={18} color={colors.danger} />
            </TouchableOpacity>
          ) : null}
        </View>
      ))}
      {active.length === 0 && !builtIns.length ? <Text style={{ color: colors.muted, marginBottom: 6 }}>Nothing added yet.</Text> : null}

      <Modal visible={sheet} transparent animationType="slide" onRequestClose={() => setSheet(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end' }}>
          <Pressable style={{ ...StyleFill, backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={() => setSheet(false)} />
          <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 20, maxHeight: '85%' }}>
            <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: '#DDE4E0', alignSelf: 'center', marginBottom: 12 }} />
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 12 }}>Add to {meta.title.toLowerCase()}</Text>
            {meta.byCategory ? <Text style={{ color: colors.muted, fontSize: 12, marginBottom: 8 }}>Category: {(CATEGORIES.find((c) => c.key === cat) || {}).label}</Text> : null}
            <ScrollView keyboardShouldPersistTaps="handled">
          <Input value={name} onChangeText={setName} placeholder={meta.placeholder} autoFocus onSubmitEditing={isFert || isExpItem || extraKey ? undefined : () => add(true)} returnKeyType="done" />
          {isFert ? (
            <View style={ui.row}>
              <View style={{ flex: 1, marginRight: 6 }}>
                <Input label="Default rate (₹)" value={rate} onChangeText={setRate} keyboardType="decimal-pad" placeholder="e.g. 270" />
              </View>
              <View style={{ flex: 1 }}>
                <Select label="Per unit" value={unit} options={units} onChange={setUnit} />
              </View>
            </View>
          ) : null}
          {extraKey ? <Input label={`${extraLabel} (optional)`} value={upi} onChangeText={setUpi} autoCapitalize={isShareName ? 'characters' : 'none'} placeholder={extraPh} /> : null}
          {isExpItem && name.trim() ? (
            <>
              <Text style={{ color: colors.muted, fontSize: 12, marginBottom: 6 }}>How is it entered?</Text>
              <Chips options={ITEM_FIELDS} value={fields || guessItemFields(name)} onChange={setFields} scroll={false} />
              <Text style={{ color: colors.muted, fontSize: 12, marginTop: -4, marginBottom: 8 }}>{(ITEM_FIELDS.find((f) => f.key === (fields || guessItemFields(name))) || {}).hint}</Text>
              {forEvents ? (
                <>
                  <Text style={{ color: colors.muted, fontSize: 12, marginBottom: 6 }}>Link to event types (optional). Linked items show only for those events; others show for every event.</Text>
                  <Chips options={EVENT_TYPES} value={evTypes} onChange={setEvTypes} multi scroll={false} />
                </>
              ) : null}
            </>
          ) : null}
            </ScrollView>
            <View style={[ui.row, { marginTop: 6 }]}>
              <Button title="Save & add another" variant="outline" loading={busy} disabled={!name.trim()} onPress={() => add(true)} style={{ flex: 1, marginRight: 8 }} />
              <Button title="Save" loading={busy} disabled={!name.trim()} onPress={() => add(false)} style={{ flex: 1 }} />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {hidden.length && canEdit ? (
        <TouchableOpacity onPress={() => setShowHidden((v) => !v)} style={{ marginTop: 10 }}>
          <Text style={{ color: colors.muted, fontSize: 12 }}>{showHidden ? 'Hide' : 'Show'} removed ({hidden.length})</Text>
        </TouchableOpacity>
      ) : null}
      {showHidden
        ? hidden.map((i) => (
            <TouchableOpacity key={i.id} onPress={() => toggle(i)} style={[ui.row, { paddingVertical: 5 }]}>
              <Ionicons name="refresh" size={14} color={colors.primary} style={{ marginRight: 6 }} />
              <Text style={{ color: colors.muted, textDecorationLine: 'line-through' }}>{i.name}</Text>
            </TouchableOpacity>
          ))
        : null}
    </Card>
  );
}

const StyleFill = { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 };
const LIST_COLORS = ['#1B7F5A', '#E8710A', '#6D4C41', '#2D6CDF', '#8E44AD', '#C0392B', '#0288D1', '#D81B60', '#5E35B1', '#B8860B', '#00897B', '#7CB342', '#D98A00', '#3F51B5'];
const listColor = (k) => LIST_COLORS[Math.max(0, Object.keys(MASTER_LISTS).indexOf(k)) % LIST_COLORS.length];

export default function MasterLists() {
  const { profile } = useAuth();
  const items = useMasterItems();
  const { isTablet } = useLayout();
  const [tab, setTab] = useState(null);
  if (!items) return <Loader />;

  const keys = Object.keys(MASTER_LISTS);
  const count = (k) => items.filter((i) => i.list === k && i.active !== false).length;
  if (tab)
    return (
      <Screen>
        <ListCard key={tab} listKey={tab} items={items} profile={profile} onBack={() => setTab(null)} />
      </Screen>
    );
  return (
    <Screen>
      <Text style={{ color: colors.muted, marginBottom: 14 }}>Options shown in the dropdowns. Tap a list to see it and add to it.</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
        {keys.map((k) => {
          const c = listColor(k);
          return (
            <TouchableOpacity
              key={k}
              onPress={() => setTab(k)}
              activeOpacity={0.85}
              style={{ width: isTablet ? '32%' : '48.5%', backgroundColor: '#fff', borderRadius: 18, padding: 14, marginBottom: 10, shadowColor: '#0B3D2A', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2 }}
            >
              <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: c + '1C', alignItems: 'center', justifyContent: 'center', marginBottom: 8 }}>
                <Ionicons name={MASTER_LISTS[k].icon} size={18} color={c} />
              </View>
              <Text style={{ fontSize: 14, fontWeight: '800', color: colors.text }} numberOfLines={2}>
                {MASTER_LISTS[k].title}
              </Text>
              <Text style={{ fontSize: 11, color: colors.muted, marginTop: 2 }}>{count(k)} items</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </Screen>
  );
}
