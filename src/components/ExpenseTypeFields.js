import React, { useState } from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Text } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useMasterItems } from '../hooks';
import { Chips, Label } from './ui';
import Select from './Select';
import { colors, SUBCATEGORIES, FARM_TYPES_DEFAULT, UNITS_DEFAULT, guessItemFields } from '../theme';

// Lists for the dropdowns: built-in farm types + custom ones, fertilizers, children
export function useTypeLists() {
  const items = (useMasterItems() || []).filter((i) => i.active !== false);
  const byName = (a, b) => a.name.localeCompare(b.name);
  return {
    farmTypes: [
      ...FARM_TYPES_DEFAULT,
      ...items.filter((i) => i.list === 'farmType').sort(byName).map((i) => ({ key: i.id, label: i.name, icon: 'pricetag-outline' })),
    ],
    fertilizers: items
      .filter((i) => i.list === 'fertilizer')
      .sort(byName)
      .map((i) => ({ key: i.id, label: i.name, icon: 'flask-outline', defaultRate: i.defaultRate || null, unit: i.unit || '', sub: i.defaultRate ? `₹${i.defaultRate} / ${i.unit || 'unit'}` : undefined })),
    tillingTypes: items.filter((i) => i.list === 'tillingType').sort(byName).map((i) => ({ key: i.id, label: i.name, icon: 'construct-outline' })),
    units: [...UNITS_DEFAULT, ...items.filter((i) => i.list === 'unit' && !UNITS_DEFAULT.some((d) => d.key.toLowerCase() === i.name.toLowerCase())).sort(byName).map((i) => ({ key: i.name, label: i.name }))],
    insecticides: items.filter((i) => i.list === 'insecticide').sort(byName).map((i) => ({ key: i.id, label: i.name, icon: 'bug-outline' })),
    workTypes: items.filter((i) => i.list === 'workType').sort(byName).map((i) => ({ key: i.id, label: i.name, icon: 'hammer-outline' })),
    children: items.filter((i) => i.list === 'child').sort(byName).map((i) => ({ key: i.id, label: i.name, icon: 'happy-outline' })),
    persons: items.filter((i) => i.list === 'person').sort(byName).map((i) => ({ key: i.id, label: i.name, icon: 'person-outline' })),
    // admin-managed expense items per category (for the item dropdown on each line)
    expenseItems: ['home', 'farm', 'child', 'personal', 'other', 'vehicle', 'gift'].reduce((acc, cat) => {
      acc[cat] = items
        .filter((i) => i.list === 'expenseItem' && i.category === cat)
        .sort(byName)
        .map((i) => ({ key: i.id, label: i.name, icon: 'pricetag-outline', fields: i.fields || guessItemFields(i.name), eventTypes: i.eventTypes || [], defaultRate: i.defaultRate || null, unit: i.unit || '' }));
      return acc;
    }, {}),
  };
}

// How the items are entered for this category / type:
//  item     – choose an item + quantity, unit, rate (fertilizer: admin units + default rate)
//  goods    – type items + quantity, rate optional (Groceries)
//  goodsQty – type items + quantity, plus a total amount (Clothing)
//  amount   – only an amount (Electricity bill, PMC tax, child education)
//  pumps    – insecticide: pumps × ml per pump = total ml
//  labour   – labourers: name, work done, charge/day × days
// "Other" items for an event: items linked to this event type + items not linked to any event type
export const eventItemsFor = (lists, eventType) =>
  (lists.expenseItems.other || []).filter((i) => !(i.eventTypes || []).length || (eventType && i.eventTypes.includes(eventType)));

export function itemConfig(category, subType, lists, { eventType } = {}) {
  if (category === 'farm') {
    if (subType === 'fertilizer') return { mode: 'item', options: lists.fertilizers, word: 'fertilizer', title: 'Fertilizers', units: lists.units, hidePrices: true };
    if (subType === 'insecticide')
      return { mode: 'pumps', options: lists.insecticides, word: 'insecticide', title: 'Insecticides', subtitle: 'Number of pumps × ml per pump = total ml needed.', hidePrices: true };
    if (subType === 'labour')
      return { mode: 'labour', options: lists.workTypes, word: 'labour', title: 'Labour', subtitle: 'Add each labourer: charge per day × days worked is calculated for you.' };
    if (subType === 'tilling') return { mode: 'item', options: lists.tillingTypes, word: 'tilling work', title: 'Tilling' };
    return { mode: 'item', options: lists.expenseItems.farm || [], word: 'item', title: 'Items' };
  }
  // event: item dropdown uses the admin's "Other" expense items (+ type a name)
  if (category === 'event') return { mode: 'item', options: eventItemsFor(lists, eventType), word: 'item', title: 'Items', subtitle: 'What was bought or paid for. Quantity × rate, or just the amount.' };
  // home / child / other: the chosen expense item decides the fields
  const it = (lists.expenseItems[category] || []).find((x) => x.key === subType);
  const fields = it ? it.fields : 'goods';
  if (fields === 'text')
    return { mode: 'text', title: it ? it.label : 'Details', subtitle: 'Write what is needed. Add the amount if you know it; otherwise it is filled in when paid.' };
  if (fields === 'amount') return { mode: 'amount', title: it ? it.label : 'Amount', subtitle: 'Just enter the amount.' };
  if (fields === 'goodsQty') return { mode: 'goodsQty', word: 'item', title: it ? it.label : 'Items', subtitle: 'Add each item and quantity, then the total amount.' };
  return { mode: 'goods', word: 'item', title: it ? it.label : 'Items', subtitle: 'Item and quantity; rate is optional. Without rates, enter the total amount.' };
}

// Returns an error message if a required dropdown is missing, else null
export function typeFieldsError(f, lists) {
  if (f.category === 'child') {
    if ((lists.expenseItems.child || []).length && !f.subType) return 'Choose what the child expense is for.';
    if (lists.children.length && !f.childId) return 'Choose the child.';
  }
  if (f.category === 'farm') {
    if (!f.subType) return 'Choose the farm expense type.';
  }
  if (['home', 'personal', 'other', 'vehicle', 'gift'].includes(f.category) && (lists.expenseItems[f.category] || []).length && !f.subType) return 'Choose what the expense is for.';
  return null;
}

// Values reset when the category changes
export const clearTypeFields = { subType: null, subTypeLabel: null, childId: null, childName: '', fertilizerId: null, fertilizerName: null, personId: null, personName: '' };

// Step 2 of a new expense. Each tap moves on by itself: onPicked() is called after the last choice.
//  child: which child → what for · personal: what for · farm: type (fertilizer → which crop)
export default function ExpenseTypeFields({ f, setF, onPicked = () => {}, crops = [], fixedCrop = null }) {
  const lists = useTypeLists();
  const patch = (p) => setF((s) => ({ ...s, ...p }));
  const [kidPage, setKidPage] = useState(!f.childId);
  const [cropPage, setCropPage] = useState(false);
  const done = (p) => {
    patch(p);
    onPicked();
  };

  if (f.category === 'child') {
    if (!lists.children.length)
      return (
        <>
          <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 12 }}>No children added yet. The admin can add them in Dropdown Lists.</Text>
          <ExpenseForSelect f={f} patch={done} opts={lists.expenseItems.child || []} placeholder="e.g. School fees, Stationery" />
        </>
      );
    if (kidPage || !f.childId)
      return (
        <>
          <Hint text="Tap the child — the next page opens by itself." />
          <KidTiles
            kids={lists.children}
            value={f.childId}
            onPick={(k) => {
              patch({ childId: k, childName: lists.children.find((c) => c.key === k).label });
              setTimeout(() => setKidPage(false), 140);
            }}
          />
        </>
      );
    return (
      <>
        <BackChip icon="happy-outline" text={`For ${f.childName}`} onPress={() => setKidPage(true)} />
        <ExpenseForSelect f={f} patch={done} opts={lists.expenseItems.child || []} placeholder="e.g. School fees, Stationery" />
      </>
    );
  }

  if (['home', 'other', 'vehicle', 'gift', 'personal'].includes(f.category)) {
    return (
      <>
        <Hint text="Tap one — moves on by itself." />
        <ExpenseForSelect
          f={f}
          patch={done}
          opts={lists.expenseItems[f.category] || []}
          placeholder={f.category === 'vehicle' ? 'e.g. Petrol, Service, Insurance' : f.category === 'gift' ? 'e.g. Wedding gift, Birthday gift' : 'e.g. Groceries, Electricity bill'}
        />
      </>
    );
  }

  if (f.category === 'farm') {
    if (cropPage && f.subType)
      return (
        <>
          <BackChip icon="leaf-outline" text={f.subTypeLabel || 'Farm'} onPress={() => setCropPage(false)} />
          <Hint text="Which crop? Tap it — the next page opens by itself." />
          <CropTiles
            crops={crops}
            value={f.sections[0] && f.sections[0].crop ? f.sections[0].crop.id : null}
            onPick={(c) => {
              setF((s) => ({ ...s, sections: [{ ...s.sections[0], crop: c }, ...s.sections.slice(1)] }));
              onPicked();
            }}
          />
        </>
      );
    return (
      <>
        <Hint text="Tap one — moves on by itself." />
        <ForTiles
          options={lists.farmTypes}
          value={f.subType}
          onChange={(k) => {
            patch({ subType: k, subTypeLabel: lists.farmTypes.find((t) => t.key === k).label, ...(k !== 'fertilizer' ? { fertilizerId: null, fertilizerName: null } : {}) });
            if (crops.length && !fixedCrop) setTimeout(() => setCropPage(true), 140);
            else onPicked();
          }}
        />
      </>
    );
  }
  return null;
}

const Hint = ({ text }) => <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 12 }}>{text}</Text>;
const BackChip = ({ icon, text, onPress }) => (
  <TouchableOpacity onPress={onPress} activeOpacity={0.8} style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', backgroundColor: '#EAF1FD', borderRadius: 14, paddingHorizontal: 11, paddingVertical: 6, marginBottom: 12 }}>
    <Ionicons name={icon} size={14} color="#1F4FA8" />
    <Text style={{ color: '#1F4FA8', fontWeight: '700', fontSize: 12, marginLeft: 6 }}>{text}</Text>
    <Text style={{ color: '#5B7BB8', fontSize: 12, marginLeft: 8 }}>change</Text>
  </TouchableOpacity>
);

// Children as big round initials (2 per row)
const KID_COLORS = ['#2D6CDF', '#D81B60', '#E8710A', '#7B4DD6', '#0E8C6A', '#0288D1'];
function KidTiles({ kids, value, onPick }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
      {kids.map((k, i) => {
        const c = KID_COLORS[i % KID_COLORS.length];
        const on = value === k.key;
        return (
          <TouchableOpacity
            key={k.key}
            onPress={() => onPick(k.key)}
            activeOpacity={0.85}
            style={{ width: '48.5%', alignItems: 'center', paddingVertical: 18, paddingHorizontal: 8, borderRadius: 22, marginBottom: 12, backgroundColor: on ? c + '14' : '#fff', borderWidth: 2, borderColor: on ? c : 'transparent', shadowColor: '#0B3D2A', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2 }}
          >
            <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: c, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#fff', fontSize: 24, fontWeight: '800' }}>{(k.label || '?')[0].toUpperCase()}</Text>
            </View>
            <Text style={{ marginTop: 8, fontSize: 16, fontWeight: '800', color: colors.text }} numberOfLines={1}>
              {k.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// Growing crops as cards: crop · farm · stage
const CROP_COLORS = ['#1B7F5A', '#7CB342', '#8E44AD', '#D98A00', '#0288D1', '#C0392B'];
function CropTiles({ crops, value, onPick }) {
  return (
    <View>
      {crops.map((c, i) => {
        const col = CROP_COLORS[i % CROP_COLORS.length];
        const on = value === c.id;
        return (
          <TouchableOpacity
            key={c.id}
            onPress={() => onPick(c)}
            activeOpacity={0.85}
            style={{ flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 20, marginBottom: 10, backgroundColor: on ? colors.primaryLight : '#fff', borderWidth: 2, borderColor: on ? colors.primary : 'transparent', shadowColor: '#0B3D2A', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2 }}
          >
            <View style={{ width: 46, height: 46, borderRadius: 15, backgroundColor: col, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
              <Ionicons name="leaf" size={22} color="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }} numberOfLines={1}>
                {c.cropName}
              </Text>
              <Text style={{ fontSize: 12, color: colors.muted }} numberOfLines={1}>
                {c.farmName} · {c.farmCode}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#B5BDB9" />
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// "Expense for" as tiles (2 per row); a long list falls back to a searchable dropdown
const FOR_COLORS = ['#1B7F5A', '#E8710A', '#6D4C41', '#C0392B', '#7CB342', '#0288D1', '#7B4DD6', '#D98A00', '#2D6CDF', '#C2185B'];
export function ForTiles({ value, options, onChange }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 6 }}>
      {options.map((o, i) => {
        const on = value === o.key;
        const c = FOR_COLORS[i % FOR_COLORS.length];
        return (
          <TouchableOpacity
            key={o.key}
            onPress={() => onChange(o.key)}
            activeOpacity={0.85}
            style={{ width: '48.5%', flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: 16, marginBottom: 8, backgroundColor: on ? colors.primaryLight : '#fff', borderWidth: 2, borderColor: on ? colors.primary : 'transparent', shadowColor: '#0B3D2A', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 }}
          >
            <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: c + '1F', alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
              <Ionicons name={o.icon || 'pricetag-outline'} size={16} color={c} />
            </View>
            <Text style={{ flex: 1, fontWeight: '700', color: colors.text, fontSize: 14 }} numberOfLines={2}>
              {o.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function ExpenseForSelect({ f, patch, opts, placeholder }) {
  if (!opts.length)
    return <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 12 }}>No expense items for this type yet. The admin can add them in Dropdown Lists → Expense items.</Text>;
  const all = [...opts, { key: '__other', label: 'Something else', icon: 'create-outline' }];
  const pick = (k) => patch({ subType: k, subTypeLabel: k === '__other' ? null : opts.find((o) => o.key === k).label });
  if (all.length <= 12) return <ForTiles value={f.subType} options={all} onChange={pick} />;
  return <Select label="Expense for *" value={f.subType} options={all} onChange={pick} placeholder={placeholder} searchable />;
}
