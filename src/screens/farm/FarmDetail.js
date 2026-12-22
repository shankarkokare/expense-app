import React, { useLayoutEffect, useState } from 'react';
import { View, TouchableOpacity, Alert } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useFarms, useCrops, useExpenses } from '../../hooks';
import { deleteFarm } from '../../services/db';
import { Screen, Grid, Card, Field, Title, Chips, Button, Empty, Loader, Collapsible } from '../../components/ui';
import CropCard from '../../components/CropCard';
import { colors } from '../../theme';
import { fmtArea, money, spentAmount } from '../../utils/format';
import { farmShare } from '../../utils/lineItems';
import { saleSummary, cropStage } from '../../utils/cropSales';

const FILTERS = [
  { key: 'active', label: 'Growing' },
  { key: 'sell_awaiting', label: 'Sell Awaiting' },
  { key: 'sold', label: 'Sold' },
  { key: 'all', label: 'All' },
];

export default function FarmDetail({ route, navigation }) {
  const { farmId } = route.params;
  const { profile } = useAuth();
  const farms = useFarms();
  const crops = useCrops();
  const expenses = useExpenses(profile);
  const [filter, setFilter] = useState('active');
  const farm = farms?.find((f) => f.id === farmId);
  const isAdmin = profile.role === 'admin';

  useLayoutEffect(() => {
    navigation.setOptions({
      title: farm ? farm.name : 'Farm',
      headerRight: isAdmin && farm
        ? () => (
            <TouchableOpacity onPress={() => navigation.navigate('FarmForm', { farm })}>
              <Ionicons name="create-outline" size={24} color={colors.primary} />
            </TouchableOpacity>
          )
        : undefined,
    });
  }, [navigation, farm, isAdmin]);

  if (!farms || !crops) return <Loader />;
  if (!farm) return <Screen><Empty text="Farm not found." /></Screen>;

  const farmCrops = crops.filter((c) => c.farmId === farmId);
  const active = farmCrops.filter((c) => c.status === 'active');
  const used = active.reduce((s, c) => s + Number(c.area || 0), 0);
  const list = farmCrops.filter((c) => filter === 'all' || cropStage(c) === filter);

  return (
    <Screen>
      <Card>
        <Field label="Farm ID" value={farm.farmCode} />
        <Field label="Size" value={fmtArea(farm.size, farm.unit)} />
        <Field label="Under crop now" value={`${fmtArea(used, farm.unit)} · Free ${fmtArea(Math.max(0, farm.size - used), farm.unit)}`} />
        {isAdmin && expenses ? (
          <Field
            label="Expenses recorded for this farm's crops"
            value={money(
              expenses
                .filter((e) => ['approved', 'processing', 'partial', 'review', 'processed', 'settled', 'paid'].includes(e.status))
                .reduce((s, e) => s + farmShare(e, farmId, spentAmount(e)), 0)
            )}
          />
        ) : null}
        {isAdmin && expenses ? (() => {
          const spent = expenses
            .filter((e) => ['approved', 'processing', 'partial', 'review', 'processed', 'settled', 'paid'].includes(e.status))
            .reduce((t, e) => t + farmShare(e, farmId, spentAmount(e)), 0);
          const revenue = farmCrops.reduce((t, c) => t + saleSummary(c).revenue, 0);
          const profit = revenue - spent;
          return revenue ? (
            <Field label="Return from crop sales · profit" value={`${money(revenue)} · ${profit >= 0 ? 'profit' : 'loss'} ${money(Math.abs(profit))}`} />
          ) : null;
        })() : null}
        {farm.location ? <Field label="Location" value={farm.location} /> : null}
        {farm.notes ? <Field label="Notes" value={farm.notes} /> : null}
        {!farm.active ? <Text style={{ color: colors.danger, marginTop: 8 }}>This farm is inactive. New crops can't be registered.</Text> : null}
      </Card>

      {farm.active && active.length ? (
        <Text style={{ color: colors.muted, marginBottom: 10 }}>{active.map((c) => c.cropName).join(', ')} is growing here. A new crop can be registered after it is harvested or cancelled.</Text>
      ) : farm.active ? (
        <Button title="Register Crop on this Farm" icon="leaf-outline" onPress={() => navigation.navigate('CropForm', { farmId })} style={{ marginBottom: 6 }} />
      ) : null}

      <Collapsible title="Crops" icon="leaf-outline" count={farmCrops.length}>
        <Chips options={FILTERS} value={filter} onChange={setFilter} />
        {list.length === 0 ? (
          <Empty icon="leaf-outline" text="No crops here." />
        ) : (
          <Grid items={list} keyExtractor={(c) => c.id} renderItem={(c) => <CropCard crop={c} onPress={() => navigation.navigate('CropDetail', { cropId: c.id })} />} />
        )}
      </Collapsible>
      {isAdmin ? (
        <Button
          title="Delete Farm"
          icon="trash-outline"
          variant="danger"
          style={{ marginTop: 16 }}
          onPress={() =>
            Alert.alert(
              `Delete ${farm.name}?`,
              `This permanently deletes the farm${farmCrops.length ? ` and its ${farmCrops.length} crop${farmCrops.length === 1 ? '' : 's'}` : ''}. Expenses already recorded keep the farm/crop name.`,
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete',
                  style: 'destructive',
                  onPress: () =>
                    deleteFarm(farm.id, crops)
                      .then(() => navigation.goBack())
                      .catch((err) => Alert.alert('Error', err.message)),
                },
              ]
            )
          }
        />
      ) : null}
    </Screen>
  );
}
