import React from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Text } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

// Green header with greeting, small stats and a main action button
export default function HomeHeader({ name, stats = [], actionLabel, onAction }) {
  return (
    <View style={{ backgroundColor: colors.primary, borderRadius: 20, padding: 18, marginBottom: 16 }}>
      <Text style={{ color: '#D8F3E7', fontSize: 14 }}>{greeting()},</Text>
      <Text style={{ color: '#fff', fontSize: 22, fontWeight: '800', marginBottom: 14 }}>{name}</Text>
      {stats.length ? (
        <View style={{ flexDirection: 'row', marginBottom: actionLabel ? 14 : 0 }}>
          {stats.map((s, i) => (
            <TouchableOpacity
              key={s.label}
              onPress={s.onPress}
              disabled={!s.onPress}
              style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 14, padding: 10, marginLeft: i ? 8 : 0 }}
            >
              <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800' }}>{s.value}</Text>
              <Text style={{ color: '#D8F3E7', fontSize: 12, marginTop: 2 }} numberOfLines={1}>
                {s.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}
      {actionLabel ? (
        <TouchableOpacity
          onPress={onAction}
          activeOpacity={0.85}
          style={{ backgroundColor: '#fff', borderRadius: 14, height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}
        >
          <Ionicons name="add-circle" size={22} color={colors.primary} style={{ marginRight: 6 }} />
          <Text style={{ color: colors.primaryDark, fontWeight: '800', fontSize: 16 }}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
