import React from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Text } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import { useLayout } from './ui';

// Expense type as big white tiles with a coloured icon (3 per row on a phone).
// inset: horizontal space taken by whatever the tiles sit in (screen padding + card padding)
export default function CategoryTiles({ options, value, onChange, inset = 64, small = false }) {
  const { width, isTablet } = useLayout();
  const cols = isTablet ? 8 : small ? 4 : 3;
  const gap = small ? 8 : 10;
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
              borderRadius: small ? 16 : 20,
              paddingVertical: small ? 10 : 14,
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
            <View style={{ width: small ? 34 : 46, height: small ? 34 : 46, borderRadius: small ? 11 : 15, backgroundColor: color, alignItems: 'center', justifyContent: 'center', marginBottom: small ? 6 : 8, shadowColor: color, shadowOpacity: 0.35, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 3 }}>
              <Ionicons name={(c.icon || '').replace('-outline', '')} size={small ? 17 : 22} color="#fff" />
            </View>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: small ? 12 : 13, textAlign: 'center' }} numberOfLines={1}>
              {c.label}
            </Text>
            {on ? (
              <View style={{ position: 'absolute', top: 5, right: 5, width: small ? 16 : 20, height: small ? 16 : 20, borderRadius: 10, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="checkmark" size={small ? 10 : 13} color="#fff" />
              </View>
            ) : null}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
