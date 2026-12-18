import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import { useLayout } from './ui';

// Expense type as big white tiles with a coloured icon (3 per row on a phone).
// inset: horizontal space taken by whatever the tiles sit in (screen padding + card padding)
export default function CategoryTiles({ options, value, onChange, inset = 64 }) {
  const { width, isTablet } = useLayout();
  const cols = isTablet ? 6 : 3;
  const gap = 10;
  const w = (Math.min(width, 560) - inset - (cols - 1) * gap) / cols;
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
            accessibilityState={{ selected: on }}
            style={{
              width: w,
              marginRight: (i + 1) % cols ? gap : 0,
              marginBottom: gap,
              borderRadius: 20,
              paddingVertical: 14,
              alignItems: 'center',
              backgroundColor: on ? color + '14' : '#fff',
              borderWidth: 2,
              borderColor: on ? color : 'transparent',
              shadowColor: '#0B3D2A',
              shadowOpacity: 0.07,
              shadowRadius: 10,
              shadowOffset: { width: 0, height: 3 },
              elevation: 2,
            }}
          >
            <View style={{ width: 46, height: 46, borderRadius: 15, backgroundColor: color, alignItems: 'center', justifyContent: 'center', marginBottom: 8, shadowColor: color, shadowOpacity: 0.35, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 3 }}>
              <Ionicons name={(c.icon || '').replace('-outline', '')} size={22} color="#fff" />
            </View>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13, textAlign: 'center' }} numberOfLines={2}>
              {c.label}
            </Text>
            {on ? (
              <View style={{ position: 'absolute', top: 7, right: 7, width: 20, height: 20, borderRadius: 10, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="checkmark" size={13} color="#fff" />
              </View>
            ) : null}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
