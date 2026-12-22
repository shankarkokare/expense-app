import React, { useState } from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useTrips } from '../../hooks';
import { Screen, Empty, Loader } from '../../components/ui';
import { colors } from '../../theme';
import { money, fmtDate } from '../../utils/format';
import { TEAL, TRIP_TYPES, typeOf, initials, AV } from './tripShared';

// Trips: personal, family or business. Kept apart from the main expense totals.
export default function TripsScreen({ navigation }) {
  const { profile } = useAuth();
  const trips = useTrips(profile);
  const [type, setType] = useState('All');
  if (!trips) return <Loader />;
  const list = trips
    .filter((t) => type === 'All' || t.type === type)
    .sort((a, b) => (a.status === 'settled') - (b.status === 'settled') || (b.startDate || '').localeCompare(a.startDate || ''));
  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <View style={{ flexDirection: 'row', marginBottom: 14 }}>
          {['All', ...TRIP_TYPES.map((t) => t.key)].map((k) => (
            <TouchableOpacity key={k} onPress={() => setType(k)} style={{ paddingHorizontal: 13, paddingVertical: 8, borderRadius: 14, marginRight: 6, backgroundColor: type === k ? TEAL : '#fff' }}>
              <Text style={{ fontWeight: '800', fontSize: 12, color: type === k ? '#fff' : colors.muted }}>{k}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {list.length ? null : <Empty icon="airplane-outline" text="No trips yet. Tap New trip to start one." />}
        {list.map((t) => {
          const ty = typeOf(t.type);
          const done = t.status === 'settled';
          return (
            <TouchableOpacity key={t.id} onPress={() => navigation.navigate('TripDetail', { id: t.id })} activeOpacity={0.88} style={{ backgroundColor: ty.color, borderRadius: 24, padding: 18, marginBottom: 14, overflow: 'hidden', opacity: done ? 0.6 : 1, elevation: 4, shadowColor: ty.color, shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 5 } }}>
              <View style={{ position: 'absolute', right: -26, top: -30, width: 110, height: 110, borderRadius: 55, backgroundColor: 'rgba(255,255,255,0.1)' }} />
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={{ color: '#fff', fontWeight: '800', fontSize: 11, backgroundColor: 'rgba(255,255,255,0.22)', borderRadius: 10, paddingHorizontal: 9, paddingVertical: 4, overflow: 'hidden' }}>{t.type}</Text>
                <Text style={{ color: 'rgba(255,255,255,0.9)', fontSize: 12, marginLeft: 8 }}>
                  {t.startDate ? fmtDate(t.startDate) : ''}
                  {t.endDate && t.endDate !== t.startDate ? ' – ' + fmtDate(t.endDate) : ''}
                  {done ? ' · settled' : ''}
                </Text>
              </View>
              <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800', marginTop: 10 }}>{t.name}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 12 }}>
                <View style={{ flexDirection: 'row', flex: 1 }}>
                  {(t.people || []).slice(0, 4).map((p, i) => (
                    <View key={p.id} style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: AV[i % AV.length], borderWidth: 2, borderColor: '#fff', marginLeft: i ? -8 : 0, alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ color: '#fff', fontSize: 10, fontWeight: '800' }}>{initials(p.name)}</Text>
                    </View>
                  ))}
                  {(t.people || []).length > 4 ? <Text style={{ color: '#fff', fontWeight: '800', marginLeft: 6, alignSelf: 'center' }}>+{t.people.length - 4}</Text> : null}
                </View>
                <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800' }}>{money(t.spent || 0)}</Text>
              </View>
            </TouchableOpacity>
          );
        })}
        <View style={{ height: 80 }} />
      </Screen>
      <TouchableOpacity onPress={() => navigation.navigate('TripForm')} activeOpacity={0.85} style={{ position: 'absolute', right: 20, bottom: 28, flexDirection: 'row', alignItems: 'center', backgroundColor: TEAL, borderRadius: 24, paddingHorizontal: 18, paddingVertical: 13, elevation: 6 }}>
        <Ionicons name="add" size={20} color="#fff" />
        <Text style={{ color: '#fff', fontWeight: '800', marginLeft: 6 }}>New trip</Text>
      </TouchableOpacity>
    </View>
  );
}
