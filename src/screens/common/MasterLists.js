import React, { useState } from 'react';
import { View, Text, Alert, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useMasterItems } from '../../hooks';
import { addMasterItem, setMasterItemActive, updateMasterItem, deleteMasterItem } from '../../services/db';
import Select from '../../components/Select';
import { Screen, Card, Chips, Input, Button, Loader, useLayout, styles as ui } from '../../components/ui';
import { colors, MASTER_LISTS, FARM_TYPES_DEFAULT, FUND_TYPES_DEFAULT, CATEGORIES, UNITS_DEFAULT, ITEM_FIELDS, EVENT_TYPES, guessItemFields } from '../../theme';

// Admin & supervisor: manage the dropdown options used in expense requests
function ListCard({ listKey, items, profile }) {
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

  const add = async () => {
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
        <Ionicons name={meta.icon} size={20} color={colors.primary} style={{ marginRight: 8 }} />
        <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text, flex: 1 }}>{meta.title}</Text>
        {!canEdit ? <Text style={{ color: colors.muted, fontSize: 12 }}>Admin only</Text> : null}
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

      {canEdit ? (
        <View style={{ marginTop: 12 }}>
          <Input value={name} onChangeText={setName} placeholder={meta.placeholder} onSubmitEditing={isFert || isExpItem || extraKey ? undefined : add} returnKeyType="done" />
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
          <Button small title="Add" icon="add" loading={busy} disabled={!name.trim()} onPress={add} style={{ alignSelf: 'flex-start', marginTop: -4 }} />
        </View>
      ) : null}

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

export default function MasterLists() {
  const { profile } = useAuth();
  const items = useMasterItems();
  const { isTablet } = useLayout();
  const [tab, setTab] = useState('farmType');
  if (!items) return <Loader />;

  const keys = Object.keys(MASTER_LISTS);
  return (
    <Screen>
      <Text style={{ color: colors.muted, marginBottom: 12 }}>
        Options shown in the expense request dropdowns. The admin and supervisors can add, change and delete them. For expense items choose how they're entered (item & rate, item & qty, or amount only).
      </Text>
      {isTablet ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6 }}>
          {keys.map((k) => (
            <View key={k} style={{ width: '50%', paddingHorizontal: 6 }}>
              <ListCard listKey={k} items={items} profile={profile} />
            </View>
          ))}
        </View>
      ) : (
        <>
          <Chips options={keys.map((k) => ({ key: k, label: MASTER_LISTS[k].title, icon: MASTER_LISTS[k].icon }))} value={tab} onChange={setTab} />
          <ListCard key={tab} listKey={tab} items={items} profile={profile} />
        </>
      )}
    </Screen>
  );
}
