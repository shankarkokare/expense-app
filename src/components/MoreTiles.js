import React from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Text } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useLayout } from './ui';
import { colors } from '../theme';

// "More" as soft colour tiles, 3 per row (4–6 on a tablet)
export default function MoreTiles({ items }) {
  const { width, isTablet } = useLayout();
  const cols = isTablet ? 5 : 3;
  const gap = 12;
  const w = (Math.min(width, 900) - 32 - (cols - 1) * gap) / cols;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
      {items.map((x, i) => (
        <TouchableOpacity
          key={x.title}
          onPress={x.onPress}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={x.title}
          style={{ width: w, marginRight: (i + 1) % cols ? gap : 0, marginBottom: gap, backgroundColor: x.color + '14', borderRadius: 20, paddingVertical: 16, paddingHorizontal: 8, alignItems: 'center' }}
        >
          <View style={{ width: 46, height: 46, borderRadius: 15, backgroundColor: x.color, alignItems: 'center', justifyContent: 'center', marginBottom: 9, shadowColor: x.color, shadowOpacity: 0.35, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 3 }}>
            <Ionicons name={x.icon} size={22} color="#fff" />
          </View>
          <Text style={{ fontSize: 12, fontWeight: '700', color: colors.text, textAlign: 'center' }} numberOfLines={2}>
            {x.title}
          </Text>
          {x.badge ? (
            <View style={{ position: 'absolute', top: 8, right: 8, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>{x.badge}</Text>
            </View>
          ) : null}
        </TouchableOpacity>
      ))}
    </View>
  );
}
