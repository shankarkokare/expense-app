import React, { useState } from 'react';
import { View, TouchableOpacity, Platform, Modal } from 'react-native';
import { Text } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { colors } from '../theme';
import { fmtDate, isISODate, parseISODate } from '../utils/format';
import { styles as ui } from './ui';

const toISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Tap → native calendar. Value / onChange use 'YYYY-MM-DD'. Optional fields can be cleared.
export default function DateField({ label, value, onChange, minimumDate, maximumDate, optional, placeholder = 'Select date', disabled }) {
  const [iosOpen, setIosOpen] = useState(false);
  const [iosTemp, setIosTemp] = useState(null);
  const current = isISODate(value) ? parseISODate(value) : new Date();
  const min = minimumDate && isISODate(minimumDate) ? parseISODate(minimumDate) : undefined;
  const max = maximumDate && isISODate(maximumDate) ? parseISODate(maximumDate) : undefined;

  const open = () => {
    if (disabled) return;
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: current,
        mode: 'date',
        minimumDate: min,
        maximumDate: max,
        onChange: (event, d) => {
          if (event.type === 'set' && d) onChange(toISO(d));
        },
      });
    } else {
      setIosTemp(current);
      setIosOpen(true);
    }
  };

  return (
    <View style={{ marginBottom: 14 }}>
      {label ? <Text style={ui.label}>{label}</Text> : null}
      <TouchableOpacity
        onPress={open}
        activeOpacity={0.7}
        style={[ui.input, ui.row, { justifyContent: 'space-between' }, disabled && { backgroundColor: colors.bg }]}
      >
        <View style={ui.row}>
          <Ionicons name="calendar-outline" size={18} color={disabled ? colors.muted : colors.primary} style={{ marginRight: 8 }} />
          <Text style={{ fontSize: 16, color: isISODate(value) ? (disabled ? colors.muted : colors.text) : '#9AA39E' }}>
            {isISODate(value) ? fmtDate(value) : placeholder}
          </Text>
        </View>
        {optional && isISODate(value) && !disabled ? (
          <TouchableOpacity onPress={() => onChange('')} hitSlop={10}>
            <Ionicons name="close-circle" size={18} color={colors.muted} />
          </TouchableOpacity>
        ) : (
          <Ionicons name="chevron-down" size={18} color={colors.muted} />
        )}
      </TouchableOpacity>

      {Platform.OS === 'ios' ? (
        <Modal visible={iosOpen} transparent animationType="slide" onRequestClose={() => setIosOpen(false)}>
          <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' }}>
            <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingBottom: 24 }}>
              <View style={[ui.row, { justifyContent: 'space-between', padding: 14 }]}>
                <TouchableOpacity onPress={() => setIosOpen(false)}>
                  <Text style={{ color: colors.muted, fontSize: 16 }}>Cancel</Text>
                </TouchableOpacity>
                <Text style={{ fontWeight: '700', fontSize: 16, color: colors.text }}>{label || 'Select date'}</Text>
                <TouchableOpacity
                  onPress={() => {
                    if (iosTemp) onChange(toISO(iosTemp));
                    setIosOpen(false);
                  }}
                >
                  <Text style={{ color: colors.primary, fontSize: 16, fontWeight: '700' }}>Done</Text>
                </TouchableOpacity>
              </View>
              <DateTimePicker value={iosTemp || current} mode="date" display="inline" minimumDate={min} maximumDate={max} onChange={(e, d) => d && setIosTemp(d)} />
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}
