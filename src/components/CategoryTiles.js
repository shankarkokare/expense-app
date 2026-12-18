import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import { useLayout } from './ui';

// Expense type as big coloured tiles (3 per row on a phone)
export default function CategoryTiles({ options, value, onChange }) {
  const { width, isTablet } = useLayout();
  const cols = isTablet ? 6 : 3;
  const w = (Math.min(width, 560) - 32 - 32 - (cols - 1) * 8) / cols;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 6 }}>
      {options.map((c, i) => {
        const on = value === c.key;
        const color = c.color || colors.primary;
        return (
          <TouchableOpacity
            key={c.key}
            onPress={() => onChange(c.key)}
            activeOpacity={0.85}
            style={{
              width: w,
              marginRight: (i + 1) % cols ? 8 : 0,
              marginBottom: 8,
              borderRadius: 18,
              paddingVertical: 12,
              alignItems: 'center',
              backgroundColor: on ? color : color + '12',
              borderWidth: 1.5,
              borderColor: on ? color : color + '30',
              ...(on ? { shadowColor: color, shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 4 } : {}),
            }}
          >
            <View style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: on ? 'rgba(255,255,255,0.22)' : color + '1F', alignItems: 'center', justifyContent: 'center', marginBottom: 6 }}>
              <Ionicons name={c.icon} size={22} color={on ? '#fff' : color} />
            </View>
            <Text style={{ color: on ? '#fff' : colors.text, fontWeight: '700', fontSize: 12, textAlign: 'center' }} numberOfLines={2}>
              {c.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
