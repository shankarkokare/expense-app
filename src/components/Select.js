import React, { useState } from 'react';
import { View, TouchableOpacity, Modal, FlatList } from 'react-native';
import { Text, TextInput } from '../i18n/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import { styles as ui } from './ui';

// Dropdown field that opens a searchable list.
// options: [{ key, label, sub?, icon? }]  · value: key (or array of keys when multi)
export default function Select({ label, value, options, onChange, placeholder = 'Select', multi = false, disabled, emptyText = 'Nothing to choose from yet.', searchable }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const showSearch = searchable ?? options.length > 7;
  const selected = multi ? options.filter((o) => (value || []).includes(o.key)) : options.find((o) => o.key === value);
  const text = multi ? (selected.length ? selected.map((o) => o.label).join(', ') : '') : selected ? selected.label : '';
  const list = options.filter((o) => !q || (o.label + ' ' + (o.sub || '')).toLowerCase().includes(q.toLowerCase()));

  const pick = (k) => {
    if (multi) {
      const cur = value || [];
      onChange(cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k]);
    } else {
      onChange(k);
      setOpen(false);
      setQ('');
    }
  };
  const isOn = (k) => (multi ? (value || []).includes(k) : value === k);

  return (
    <View style={{ marginBottom: 14 }}>
      {label ? <Text style={ui.label}>{label}</Text> : null}
      <TouchableOpacity
        disabled={disabled}
        onPress={() => setOpen(true)}
        activeOpacity={0.7}
        style={[ui.input, ui.row, { justifyContent: 'space-between' }, disabled && { backgroundColor: colors.bg }]}
      >
        <View style={[ui.row, { flex: 1, marginRight: 8 }]}>
          {!multi && selected?.icon ? <Ionicons name={selected.icon} size={18} color={colors.primary} style={{ marginRight: 8 }} /> : null}
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ fontSize: 16, color: text ? colors.text : '#9AA39E' }}>
              {text || placeholder}
            </Text>
            {!multi && selected?.sub ? (
              <Text numberOfLines={1} style={{ fontSize: 12, color: colors.muted }}>
                {selected.sub}
              </Text>
            ) : null}
          </View>
        </View>
        <Ionicons name="chevron-down" size={18} color={colors.muted} />
      </TouchableOpacity>

      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
          <View style={[ui.row, { padding: 16, justifyContent: 'space-between', backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: colors.border }]}>
            <Text style={{ fontSize: 18, fontWeight: '700', color: colors.text, flex: 1 }}>{label || placeholder}</Text>
            <TouchableOpacity
              onPress={() => {
                setOpen(false);
                setQ('');
              }}
              hitSlop={10}
            >
              {multi ? <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 16 }}>Done</Text> : <Ionicons name="close" size={26} color={colors.text} />}
            </TouchableOpacity>
          </View>
          {showSearch ? (
            <View style={{ padding: 12, paddingBottom: 0 }}>
              <View style={[ui.input, ui.row, { paddingVertical: 8 }]}>
                <Ionicons name="search" size={18} color={colors.muted} style={{ marginRight: 8 }} />
                <TextInput value={q} onChangeText={setQ} placeholder="Search" placeholderTextColor="#9AA39E" style={{ flex: 1, fontSize: 16, color: colors.text }} autoFocus />
              </View>
            </View>
          ) : null}
          <FlatList
            data={list}
            keyExtractor={(o) => String(o.key)}
            contentContainerStyle={{ padding: 12 }}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Text style={{ color: colors.muted, textAlign: 'center', marginTop: 30 }}>{q ? 'No matches.' : emptyText}</Text>}
            renderItem={({ item }) => (
              <TouchableOpacity
                onPress={() => pick(item.key)}
                activeOpacity={0.7}
                style={[
                  ui.row,
                  {
                    backgroundColor: '#fff',
                    padding: 14,
                    borderRadius: 12,
                    marginBottom: 8,
                    borderWidth: 1.5,
                    borderColor: isOn(item.key) ? colors.primary : 'transparent',
                  },
                ]}
              >
                {item.icon ? <Ionicons name={item.icon} size={20} color={isOn(item.key) ? colors.primary : colors.muted} style={{ marginRight: 10 }} /> : null}
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 16, color: colors.text, fontWeight: isOn(item.key) ? '700' : '400' }}>{item.label}</Text>
                  {item.sub ? <Text style={{ fontSize: 13, color: colors.muted, marginTop: 2 }}>{item.sub}</Text> : null}
                </View>
                {isOn(item.key) ? <Ionicons name={multi ? 'checkbox' : 'checkmark-circle'} size={22} color={colors.primary} /> : multi ? <Ionicons name="square-outline" size={22} color={colors.muted} /> : null}
              </TouchableOpacity>
            )}
          />
        </SafeAreaView>
      </Modal>
    </View>
  );
}
