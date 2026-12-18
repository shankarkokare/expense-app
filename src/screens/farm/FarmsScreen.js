import React, { useState } from 'react';
import { View, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useFarms, useCrops } from '../../hooks';
import { Screen, Grid, Card, Stat, Title, Button, Badge, Empty, Loader, Collapsible, Chips, styles as ui } from '../../components/ui';
import CropCard from '../../components/CropCard';
import { colors } from '../../theme';
import { fmtArea, diffDays, todayISO } from '../../utils/format';
import { cropStage, isSellAwaiting } from '../../utils/cropSales';

export default function FarmsScreen({ navigation }) {
  const { profile } = useAuth();
  const farms = useFarms();
  const crops = useCrops();
  const [cropFilter, setCropFilter] = useState('active');
  if (!farms || !crops) return <Loader />;

  const isAdmin = profile.role === 'admin';
  const active = crops.filter((c) => c.status === 'active');
  const today = todayISO();
  // Harvests due in the next 30 days, or overdue
  const upcoming = active
    .filter((c) => diffDays(today, c.expectedEndDate) <= 30)
    .sort((a, b) => a.expectedEndDate.localeCompare(b.expectedEndDate));

  const stats = [
    { label: 'Farms', value: farms.filter((f) => f.active).length, icon: 'map-outline', color: colors.primary },
    { label: 'Crops growing', value: active.length, icon: 'leaf-outline', color: '#7B4DD6' },
    { label: 'Harvests in 30 days', value: upcoming.length, icon: 'calendar-outline', color: colors.warning },
    { label: 'Sell awaiting', value: crops.filter(isSellAwaiting).length, icon: 'cube-outline', color: '#D98A00' },
  ];

  return (
    <Screen>
      {isAdmin ? (
        <Button title="Register New Farm" icon="add" onPress={() => navigation.navigate('FarmForm')} style={{ marginBottom: 14 }} />
      ) : (
        <Button title="Register a Crop" icon="add" onPress={() => navigation.navigate('CropForm')} style={{ marginBottom: 14 }} disabled={!farms.some((f) => f.active)} />
      )}

      {profile.role !== 'user' ? (
        <Card onPress={() => navigation.navigate('MasterLists')} style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Ionicons name="list-outline" size={22} color="#D98A00" style={{ marginRight: 10 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700', color: colors.text }}>Dropdown lists</Text>
            <Text style={{ color: colors.muted, fontSize: 13 }}>Farm types, fertilizers, children, expense items and more</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.muted} />
        </Card>
      ) : null}

      <Grid items={stats} keyExtractor={(s) => s.label} renderItem={(s) => <Stat {...s} />} />

      <Collapsible title="Farms" icon="map-outline" count={farms.length}>
      {farms.length === 0 ? (
        <Empty icon="map-outline" text={isAdmin ? 'No farms yet. Register your first farm.' : 'No farms yet. Ask the admin to register farms.'} />
      ) : (
        <Grid
          items={farms}
          keyExtractor={(f) => f.id}
          renderItem={(f) => {
            const fc = active.filter((c) => c.farmId === f.id);
            const used = fc.reduce((s, c) => s + Number(c.area || 0), 0);
            const pct = f.size ? Math.min(1, used / f.size) : 0;
            return (
              <Card onPress={() => navigation.navigate('FarmDetail', { farmId: f.id })}>
                <View style={[ui.row, { justifyContent: 'space-between' }]}>
                  <View style={[ui.row, { flex: 1 }]}>
                    <Ionicons name="map" size={18} color={colors.primary} style={{ marginRight: 6 }} />
                    <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text, flex: 1 }} numberOfLines={1}>{f.name}</Text>
                  </View>
                  {f.active ? <Text style={{ fontWeight: '700', color: colors.muted }}>{f.farmCode}</Text> : <Badge meta={{ label: 'Inactive', color: '#7F8C8D' }} />}
                </View>
                <Text style={{ color: colors.muted, marginTop: 4 }}>
                  {fmtArea(f.size, f.unit)}
                  {f.location ? ` · ${f.location}` : ''}
                </Text>
                <Text style={{ color: colors.text, marginTop: 8, fontSize: 13 }}>
                  {fc.length} crop{fc.length === 1 ? '' : 's'} growing{fc.length ? ': ' + fc.map((c) => c.cropName).join(', ') : ''}
                </Text>
                {used > 0 ? (
                  <>
                    <View style={{ height: 6, backgroundColor: colors.border, borderRadius: 3, marginTop: 8 }}>
                      <View style={{ height: 6, width: `${pct * 100}%`, backgroundColor: colors.primary, borderRadius: 3 }} />
                    </View>
                    <Text style={{ color: colors.muted, fontSize: 12, marginTop: 4 }}>
                      {fmtArea(used, f.unit)} of {fmtArea(f.size, f.unit)} under crop
                    </Text>
                  </>
                ) : null}
              </Card>
            );
          }}
        />
      )}

      </Collapsible>

      <Collapsible title="Crops" icon="leaf-outline" count={active.length} right={upcoming.length ? <Badge meta={{ label: `${upcoming.length} harvest soon`, color: colors.warning }} /> : null}>
        <Chips
          options={[
            { key: 'active', label: 'Growing' },
            { key: 'soon', label: 'Harvest in 30 days' },
            { key: 'sell_awaiting', label: 'Sell Awaiting' },
            { key: 'sold', label: 'Sold' },
            { key: 'all', label: 'All' },
          ]}
          value={cropFilter}
          onChange={setCropFilter}
        />
        {(() => {
          const list =
            cropFilter === 'soon'
              ? upcoming
              : crops
                  .filter((c) => cropFilter === 'all' || cropStage(c) === cropFilter)
                  .sort((a, b) => (a.expectedEndDate || '').localeCompare(b.expectedEndDate || ''));
          return list.length ? (
            <Grid items={list} keyExtractor={(c) => c.id} renderItem={(c) => <CropCard crop={c} showFarm onPress={() => navigation.navigate('CropForm', { cropId: c.id })} />} />
          ) : (
            <Empty icon="leaf-outline" text="No crops here." />
          );
        })()}
      </Collapsible>
    </Screen>
  );
}
