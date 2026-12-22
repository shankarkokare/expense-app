import React from 'react';
import { View, TouchableOpacity, Switch } from 'react-native';
import { Text, TextInput } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../theme';

export const PURPLE = '#5E35B1';
export const ACT_TEMPLATES = [
  { compare: true, name: 'Venue / location', icon: 'location', color: '#D81B60' },
  { compare: true, name: 'Catering', icon: 'restaurant', color: '#1B7F5A' },
  { compare: true, name: 'Machines & equipment', icon: 'construct', color: '#E8710A' },
  { compare: true, name: 'Decoration', icon: 'color-palette', color: '#AB47BC' },
  { compare: true, name: 'Photography', icon: 'camera', color: '#2D6CDF' },
  { compare: true, name: 'DJ & sound', icon: 'musical-notes', color: PURPLE },
  { name: 'Invitations', icon: 'mail', color: '#0288D1' },
  { compare: true, name: 'Transport', icon: 'car', color: '#6D4C41' },
  { compare: true, name: 'Guest stay', icon: 'bed', color: '#00897B' },
  { name: 'Priest & rituals', icon: 'flower', color: '#D98A00' },
  { name: 'Clothes & jewellery', icon: 'shirt', color: '#C2185B' },
  { name: 'Return gifts', icon: 'gift', color: '#E53935' },
];
export const STAGES = [
  { key: 'todo', label: 'Not started', color: '#7F8C8D' },
  { key: 'comparing', label: 'Comparing', color: '#E8710A' },
  { key: 'final', label: 'Finalised', color: '#1B7F5A' },
  { key: 'done', label: 'Done', color: PURPLE },
];
export const stageOf = (k) => STAGES.find((s) => s.key === k) || STAGES[0];
export const daysTo = (iso) => {
  if (!iso) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date();
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(t.getFullYear(), t.getMonth(), t.getDate())) / 86400000);
};
export const whenLabel = (iso, today) => {
  const n = daysTo(iso);
  if (n == null) return null;
  if (n < 0) return { t: 'Overdue', c: '#C0392B' };
  if (n === 0) return { t: 'Today', c: '#E8710A' };
  if (n === 1) return { t: 'Tomorrow', c: '#E8710A' };
  return null;
};
export const shadow = { shadowColor: '#0B3D2A', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2 };
export const Pill = ({ text, color }) => (
  <Text style={{ fontSize: 11, fontWeight: '800', color, backgroundColor: color + '18', borderRadius: 10, paddingHorizontal: 9, paddingVertical: 4, overflow: 'hidden' }}>{text}</Text>
);
export const Stars = ({ value = 0, size = 14, onChange }) => (
  <View style={{ flexDirection: 'row' }}>
    {[1, 2, 3, 4, 5].map((n) => (
      <TouchableOpacity key={n} disabled={!onChange} onPress={() => onChange && onChange(n === value ? 0 : n)} hitSlop={4}>
        <Ionicons name={n <= value ? 'star' : 'star-outline'} size={size} color={n <= value ? '#F5B700' : '#C9D1CD'} style={{ marginRight: 2 }} />
      </TouchableOpacity>
    ))}
  </View>
);
// type a point and tap + ; tap × to remove
export function PointList({ label, color, items, onChange, placeholder }) {
  const [t, setT] = React.useState('');
  const add = () => {
    const v = t.trim();
    if (!v) return;
    onChange([...(items || []), v]);
    setT('');
  };
  return (
    <View style={{ backgroundColor: color + '10', borderRadius: 14, padding: 10, marginBottom: 12 }}>
      <Text style={{ fontWeight: '800', color, marginBottom: 6 }}>{label}</Text>
      {(items || []).map((p, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 3 }}>
          <Ionicons name={color === '#1B7F5A' ? 'checkmark' : 'close'} size={15} color={color} />
          <Text style={{ flex: 1, color: colors.text, marginLeft: 6 }}>{p}</Text>
          <TouchableOpacity onPress={() => onChange(items.filter((_, j) => j !== i))} hitSlop={8}>
            <Ionicons name="close-circle" size={18} color="#C5CCC8" />
          </TouchableOpacity>
        </View>
      ))}
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
        <TextInput value={t} onChangeText={setT} placeholder={placeholder} onSubmitEditing={add} returnKeyType="done" blurOnSubmit={false} style={{ flex: 1, backgroundColor: '#fff', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, color: colors.text }} />
        <TouchableOpacity onPress={add} style={{ marginLeft: 6, width: 36, height: 36, borderRadius: 10, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="add" size={20} color="#fff" />
        </TouchableOpacity>
      </View>
    </View>
  );
}

// what an activity has: comparing options (with analysis), its own timeline, its own payments
export function ActivityParts({ d, upd }) {
  const rows = [
    ['compare', 'git-compare-outline', 'Compare options', 'Locations / vendors, pros & cons, analysis and result'],
    ['useTimeline', 'git-commit-outline', 'Timeline', 'Dated tasks for this activity'],
    ['usePayments', 'cash-outline', 'Payments', 'Advances and balances to pay'],
  ];
  return (
    <View style={{ backgroundColor: '#F7F5FC', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 4, marginBottom: 12 }}>
      <Text style={{ fontSize: 12, color: colors.muted, marginTop: 8 }}>This activity needs</Text>
      {rows.map(([k, icon, label, sub]) => (
        <View key={k} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8 }}>
          <Ionicons name={icon} size={18} color={PURPLE} style={{ marginRight: 10 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700', color: colors.text }}>{label}</Text>
            <Text style={{ fontSize: 11, color: colors.muted }}>{sub}</Text>
          </View>
          <Switch value={!!d[k]} onValueChange={(v) => upd({ [k]: v })} trackColor={{ true: PURPLE, false: '#D5DBD8' }} thumbColor="#fff" />
        </View>
      ))}
    </View>
  );
}
