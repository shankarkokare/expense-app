import React, { useState } from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Text } from '../../i18n/Text';
import Fab from '../../components/Fab';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useFarms, useCrops, useExpenses } from '../../hooks';
import { Screen, Grid, Card, Stat, Title, Button, Badge, Empty, Loader, Collapsible, Chips, styles as ui } from '../../components/ui';
import CropCard from '../../components/CropCard';
import { colors } from '../../theme';
import { fmtArea, diffDays, todayISO, fmtDate, money, spentAmount } from '../../utils/format';
import { cropStage, isSellAwaiting } from '../../utils/cropSales';

export default function FarmsScreen({ navigation }) {
  const { profile } = useAuth();
  const farms = useFarms();
  const crops = useCrops();
  const expenses = useExpenses(profile);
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

  const COUNTED = ['approved', 'processing', 'partial', 'review', 'processed', 'settled', 'paid'];
  const spentOn = (cropId) =>
    (expenses || [])
      .filter((e) => COUNTED.includes(e.status) && (e.cropId === cropId || (e.cropIds || []).includes(cropId)))
      .reduce((t, e) => t + spentAmount(e), 0);
  const STAGE = {
    active: { label: 'Growing', color: '#1B7F5A' },
    sell_awaiting: { label: 'Sell awaiting', color: '#D98A00' },
    sold: { label: 'Sold', color: '#2D6CDF' },
    none: { label: 'No crop now', color: '#7F8C8D' },
  };
  const farmRows = farms
    .filter((f) => f.active || isAdmin)
    .map((f) => {
      const fc = crops.filter((c) => c.farmId === f.id);
      const current = fc.find((c) => c.status === 'active') || fc.filter(isSellAwaiting).sort((a, b) => (b.expectedEndDate || '').localeCompare(a.expectedEndDate || ''))[0];
      const last = fc.filter((c) => cropStage(c) === 'sold').sort((a, b) => (b.expectedEndDate || '').localeCompare(a.expectedEndDate || ''))[0];
      const stage = current ? (current.status === 'active' ? 'active' : 'sell_awaiting') : 'none';
      let note = '';
      if (current && stage === 'active') {
        const day = diffDays(current.startDate, today) + 1;
        note = `Day ${Math.max(1, day)}${current.area ? ` · ${fmtArea(current.area, f.unit)} of ${fmtArea(f.size, f.unit)}` : ''}`;
      } else if (current) note = current.harvestedOn ? `Harvested ${fmtDate(current.harvestedOn)} · waiting to sell` : 'Waiting to sell';
      else note = last ? `Last: ${last.cropName}, sold` : 'Ready for a new crop';
      return { f, current, stage, note, spent: current ? spentOn(current.id) : 0 };
    });

  return (
    <View style={{ flex: 1 }}>
    <Screen narrow>
      {farmRows.length === 0 ? (
        <Empty icon="map-outline" text={isAdmin ? 'No farms yet. Register your first farm.' : 'No farms yet. Ask the admin to register farms.'} />
      ) : (
        farmRows.map(({ f, current, stage, note, spent }) => {
          const st = STAGE[stage];
          const openCrop = () => (current ? navigation.navigate('CropDetail', { cropId: current.id }) : f.active ? navigation.navigate('CropForm', { farmId: f.id }) : null);
          return (
            <View
              key={f.id}
              style={{ flexDirection: 'row', backgroundColor: '#fff', borderRadius: 22, marginBottom: 16, overflow: 'hidden', shadowColor: '#0B3D2A', shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2, opacity: f.active ? 1 : 0.6 }}
            >
              <View style={{ width: 6, backgroundColor: st.color, borderTopRightRadius: 6, borderBottomRightRadius: 6 }} />
              {/* left: the farm */}
              <TouchableOpacity activeOpacity={0.7} onPress={() => navigation.navigate('FarmDetail', { farmId: f.id })} style={{ width: '42%', padding: 16, paddingRight: 10, justifyContent: 'center' }}>
                <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: '#F0F3F1', alignItems: 'center', justifyContent: 'center', marginBottom: 8 }}>
                  <Ionicons name="map-outline" size={17} color={colors.text} />
                </View>
                <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }} numberOfLines={2}>
                  {f.name}
                </Text>
                <Text style={{ fontSize: 12, color: '#9AA39F' }} numberOfLines={2}>
                  {fmtArea(f.size, f.unit)}
                  {f.location ? ` · ${f.location}` : ''}
                  {!f.active ? ' · inactive' : ''}
                </Text>
                <Text style={{ fontSize: 11, color: colors.primary, fontWeight: '700', marginTop: 6 }}>Farm details ›</Text>
              </TouchableOpacity>
              <View style={{ width: 1, backgroundColor: '#EEF1EF', marginVertical: 14 }} />
              {/* right: the ongoing crop */}
              <TouchableOpacity activeOpacity={0.7} onPress={openCrop} style={{ flex: 1, padding: 16, paddingLeft: 14, justifyContent: 'center' }}>
                <View style={[ui.row, { justifyContent: 'space-between' }]}>
                  <View style={{ backgroundColor: st.color + '14', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 }}>
                    <Text style={{ fontSize: 11, fontWeight: '800', color: st.color }}>{st.label}</Text>
                  </View>
                  {current && isAdmin ? <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>{money(spent)}</Text> : null}
                </View>
                <Text style={{ fontSize: 17, fontWeight: '800', color: current ? colors.text : '#9AA39F', marginTop: 10 }} numberOfLines={1}>
                  {current ? current.cropName : 'No crop'}
                </Text>
                <Text style={{ fontSize: 12, color: colors.muted, marginTop: 2 }} numberOfLines={2}>
                  {note}
                </Text>
                <Text style={{ fontSize: 11, color: st.color, fontWeight: '700', marginTop: 6 }}>{current ? 'Crop & expenses ›' : f.active ? '+ Start crop' : ''}</Text>
              </TouchableOpacity>
            </View>
          );
        })
      )}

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
      <View style={{ height: 90 }} />
    </Screen>
    {isAdmin ? (
      <Fab label="New farm" onPress={() => navigation.navigate('FarmForm')} />
    ) : farms.some((f) => f.active) ? (
      <Fab label="New crop" onPress={() => navigation.navigate('CropForm')} />
    ) : null}
    </View>
  );
}
