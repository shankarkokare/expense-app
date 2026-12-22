import React from 'react';
import { TouchableOpacity } from 'react-native';
import { Text } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme';

// Floating "+ New …" button in the bottom-right corner
export default function Fab({ label, icon = 'add', color = colors.primary, onPress }) {
  const insets = useSafeAreaInsets();
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.88}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{ position: 'absolute', right: 20, bottom: 20 + insets.bottom, flexDirection: 'row', alignItems: 'center', backgroundColor: color, borderRadius: 28, paddingHorizontal: 20, paddingVertical: 14, shadowColor: color, shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 8 }}
    >
      <Ionicons name={icon} size={19} color="#fff" style={{ marginRight: 8 }} />
      <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>{label}</Text>
    </TouchableOpacity>
  );
}
