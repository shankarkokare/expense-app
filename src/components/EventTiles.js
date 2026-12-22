import React from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Text } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import { fmtDate } from '../utils/format';

// Active events as bright tiles (like the quick actions). Tap one to choose it.
const EV_COLORS = ['#D81B60', '#E8710A', '#5E35B1', '#0E7C9C', '#1B7F5A', '#C0392B'];
export default function EventTiles({ events, value, onPick }) {
  if (!events.length) return <Text style={{ color: colors.muted, marginBottom: 12 }}>No active events you can add expenses to.</Text>;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
      {events.map((e, i) => {
        const c = EV_COLORS[i % EV_COLORS.length];
        const on = value === e.id;
        return (
          <TouchableOpacity
            key={e.id}
            onPress={() => onPick(e)}
            activeOpacity={0.88}
            style={{ width: '48.5%', height: 140, borderRadius: 24, padding: 14, marginBottom: 12, backgroundColor: c, overflow: 'hidden', borderWidth: 3, borderColor: on ? '#fff' : c, shadowColor: c, shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 5 }, elevation: 4 }}
          >
            <View style={{ position: 'absolute', right: -26, top: -26, width: 90, height: 90, borderRadius: 45, backgroundColor: 'rgba(255,255,255,0.12)' }} />
            {e.date ? (
              <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.22)', borderRadius: 11, paddingHorizontal: 8, paddingVertical: 4 }}>
                <Ionicons name="calendar-outline" size={12} color="#fff" />
                <Text style={{ color: '#fff', fontWeight: '800', fontSize: 11, marginLeft: 4 }}>{fmtDate(e.date)}</Text>
              </View>
            ) : null}
            <View style={{ flex: 1 }} />
            <Text style={{ color: '#fff', fontSize: 16, fontWeight: '800' }} numberOfLines={2}>
              {e.name}
            </Text>
            {on ? <Ionicons name="checkmark-circle" size={20} color="#fff" style={{ position: 'absolute', right: 10, bottom: 10 }} /> : null}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
