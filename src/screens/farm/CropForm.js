import React, { useEffect, useLayoutEffect, useState } from 'react';
import { View, Alert } from 'react-native';
import { Text } from '../../i18n/Text';
import { useAuth } from '../../context/AuthContext';
import { useFarms, useCrops, useExpenses } from '../../hooks';
import { cropShare } from '../../utils/lineItems';
import HarvestPanel from '../../components/HarvestPanel';
import ExpenseCard from '../../components/ExpenseCard';
import DateField from '../../components/DateField';
import { createCrop, updateCrop, setCropStatus, deleteCrop } from '../../services/db';
import { Screen, Card, Input, Button, Chips, Label, Badge, Field, Loader, Empty, styles as ui } from '../../components/ui';
import { cropProgress } from '../../components/CropCard';
import { colors, CROP_DURATIONS, CROP_SUGGESTIONS, CROP_STATUS } from '../../theme';
import { cropStage } from '../../utils/cropSales';
import { todayISO, isISODate, addDaysISO, diffDays, fmtDate, fmtArea, fmtDateTime, money, spentAmount } from '../../utils/format';

const blank = (farmId) => {
  const start = todayISO();
  return { farmId: farmId || null, cropName: '', variety: '', area: '', startDate: start, durationDays: '120', expectedEndDate: addDaysISO(start, 120), notes: '' };
};

// Register a new crop (params.farmId optional) or view/edit one (params.cropId)
export default function CropForm({ route, navigation }) {
  const { profile } = useAuth();
  const farms = useFarms();
  const crops = useCrops();
  const cropId = route.params?.cropId;
  const crop = cropId ? crops?.find((c) => c.id === cropId) : null;
  const allExpenses = useExpenses(profile);
  const cropExpenses = cropId ? (allExpenses || []).filter((e) => e.cropId === cropId || (e.cropIds || []).includes(cropId)) : [];

  const [f, setF] = useState(blank(route.params?.farmId));
  const [loaded, setLoaded] = useState(!cropId);
  const [harvestDate, setHarvestDate] = useState(todayISO());
  const [busy, setBusy] = useState(false);

  // Load existing crop into the form once
  useEffect(() => {
    if (crop && !loaded) {
      setF({
        farmId: crop.farmId,
        cropName: crop.cropName,
        variety: crop.variety || '',
        area: crop.area ? String(crop.area) : '',
        startDate: crop.startDate,
        durationDays: String(crop.durationDays),
        expectedEndDate: crop.expectedEndDate,
        notes: crop.notes || '',
      });
      setLoaded(true);
    }
  }, [crop, loaded]);

  useLayoutEffect(() => {
    navigation.setOptions({ title: cropId ? (crop ? crop.cropName : 'Crop') : 'Register Crop' });
  }, [navigation, cropId, crop]);

  if (!farms || !crops || !loaded) return <Loader />;
  if (cropId && !crop) return <Screen><Empty text="Crop not found." /></Screen>;

  const isActive = !crop || crop.status === 'active';
  const canEdit = !crop || profile.role === 'admin' || profile.role === 'supervisor' || crop.createdBy === profile.id;
  const editable = canEdit && isActive;
  const farm = farms.find((x) => x.id === f.farmId);
  const activeFarms = farms.filter((x) => x.active);
  // a farm can have only one growing crop at a time
  const growingOn = (farmId) => crops.find((c) => c.farmId === farmId && c.status === 'active' && c.id !== cropId);
  const blockedBy = !crop && farm ? growingOn(farm.id) : null;

  // Duration ⇄ expected completion date stay in sync
  const setStart = (v) =>
    setF((s) => ({ ...s, startDate: v, expectedEndDate: isISODate(v) && Number(s.durationDays) > 0 ? addDaysISO(v, s.durationDays) : s.expectedEndDate }));
  const setDuration = (v) =>
    setF((s) => ({ ...s, durationDays: v, expectedEndDate: isISODate(s.startDate) && Number(v) > 0 ? addDaysISO(s.startDate, v) : s.expectedEndDate }));
  const setEnd = (v) =>
    setF((s) => {
      const d = isISODate(v) && isISODate(s.startDate) ? diffDays(s.startDate, v) : 0;
      return { ...s, expectedEndDate: v, durationDays: d > 0 ? String(d) : s.durationDays };
    });
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v }));

  const save = async () => {
    if (!farm) return Alert.alert('Select farm', 'Choose the farm for this crop.');
    if (blockedBy)
      return Alert.alert('Crop already growing', `${farm.name} already has ${blockedBy.cropName} growing. Harvest or cancel it before registering a new crop.`);
    if (!f.cropName.trim()) return Alert.alert('Crop name', 'Enter the crop name.');
    if (!isISODate(f.startDate)) return Alert.alert('Start date', 'Enter a valid start date (YYYY-MM-DD).');
    if (!isISODate(f.expectedEndDate)) return Alert.alert('Completion date', 'Enter a valid expected completion date (YYYY-MM-DD).');
    const days = Number(f.durationDays);
    if (!days || days <= 0 || diffDays(f.startDate, f.expectedEndDate) <= 0)
      return Alert.alert('Duration', 'Expected completion date must be after the start date.');
    if (f.area) {
      const area = Number(f.area);
      if (!area || area <= 0) return Alert.alert('Area', 'Enter a valid area or leave it blank.');
      const usedByOthers = crops
        .filter((c) => c.farmId === farm.id && c.status === 'active' && c.id !== cropId)
        .reduce((s, c) => s + Number(c.area || 0), 0);
      if (area + usedByOthers > farm.size)
        return Alert.alert(
          'Area exceeds farm size',
          `${farm.name} is ${fmtArea(farm.size, farm.unit)} and ${fmtArea(usedByOthers, farm.unit)} is already under other crops. Free: ${fmtArea(Math.max(0, farm.size - usedByOthers), farm.unit)}.`
        );
    }
    setBusy(true);
    try {
      if (crop) await updateCrop(crop.id, profile, f);
      else await createCrop(profile, farm, f);
      navigation.goBack();
    } catch (e) {
      Alert.alert('Error', e.message);
      setBusy(false);
    }
  };

  const changeStatus = (status) => {
    if (status === 'harvested' && (!isISODate(harvestDate) || diffDays(crop.startDate, harvestDate) < 0))
      return Alert.alert('Harvest date', 'Enter a valid harvest date on or after the start date.');
    Alert.alert(status === 'harvested' ? `Mark ${crop.cropName} as harvested?` : `Cancel ${crop.cropName}?`, '', [
      { text: 'No', style: 'cancel' },
      {
        text: 'Yes',
        style: status === 'cancelled' ? 'destructive' : 'default',
        onPress: async () => {
          setBusy(true);
          try {
            await setCropStatus(crop.id, profile, status, harvestDate);
            navigation.goBack();
          } catch (e) {
            Alert.alert('Error', e.message);
            setBusy(false);
          }
        },
      },
    ]);
  };

  const p = crop ? cropProgress(crop) : null;
  const ro = !editable ? { editable: false, style: { backgroundColor: colors.bg, color: colors.muted } } : {};

  return (
    <Screen narrow>
      {crop ? (
        <Card>
          <View style={[ui.row, { justifyContent: 'space-between' }]}>
            <Text style={{ fontSize: 15, color: colors.text, fontWeight: '600' }}>{crop.farmName} ({crop.farmCode})</Text>
            <Badge meta={CROP_STATUS[cropStage(crop)]} />
          </View>
          <Text style={{ color: p.color, fontWeight: '600', marginTop: 8 }}>{p.text}</Text>
          <Text style={{ color: colors.muted, fontSize: 12, marginTop: 6 }}>
            Registered by {crop.createdByName} · {fmtDateTime(crop.createdAt)}
            {crop.updatedByName ? `\nLast updated by ${crop.updatedByName}` : ''}
          </Text>
        </Card>
      ) : null}

      <Card style={{ padding: 18 }}>
        {!crop ? (
          <>
            <Label>Farm *</Label>
            {activeFarms.length ? (
              <Chips options={activeFarms.map((x) => ({ key: x.id, label: `${x.name} (${x.farmCode})${growingOn(x.id) ? ' · growing' : ''}`, icon: growingOn(x.id) ? 'leaf' : 'map-outline' }))} value={f.farmId} onChange={set('farmId')} scroll={false} />
            ) : (
              <Text style={{ color: colors.danger, marginBottom: 12 }}>No active farms. Ask the admin to register a farm.</Text>
            )}
            {farm ? <Text style={{ color: colors.muted, fontSize: 13, marginTop: -2, marginBottom: 12 }}>Farm size: {fmtArea(farm.size, farm.unit)}</Text> : null}
            {blockedBy ? (
              <Text style={{ color: colors.danger, marginTop: -6, marginBottom: 12 }}>
                {blockedBy.cropName} is still growing on this farm. Harvest or cancel it before registering a new crop.
              </Text>
            ) : null}
          </>
        ) : null}

        <Input label="Crop name *" value={f.cropName} onChangeText={set('cropName')} placeholder="e.g. Paddy" {...ro} />
        {editable && !crop ? (
          <Chips options={CROP_SUGGESTIONS.map((n) => ({ key: n, label: n }))} value={f.cropName} onChange={set('cropName')} />
        ) : null}
        <Input label="Variety (optional)" value={f.variety} onChangeText={set('variety')} placeholder="e.g. Sona Masuri" {...ro} />
        <Input label={`Area (${farm?.unit || 'acres'}, optional)`} value={f.area} onChangeText={set('area')} keyboardType="decimal-pad" {...ro} />

        <DateField label="Crop start date *" value={f.startDate} onChange={setStart} disabled={!editable} />

        <Label>Crop duration *</Label>
        {editable ? <Chips options={CROP_DURATIONS} value={CROP_DURATIONS.some((d) => d.key === f.durationDays) ? f.durationDays : null} onChange={setDuration} scroll={false} /> : null}
        <Input label="Duration (days)" value={f.durationDays} onChangeText={setDuration} keyboardType="number-pad" {...ro} />

        <DateField label="Expected completion date *" value={f.expectedEndDate} onChange={setEnd} disabled={!editable} minimumDate={f.startDate} />
        {isISODate(f.startDate) && isISODate(f.expectedEndDate) ? (
          <Text style={{ color: colors.primaryDark, marginTop: -6, marginBottom: 14 }}>
            {fmtDate(f.startDate)} → {fmtDate(f.expectedEndDate)} ({f.durationDays} days)
          </Text>
        ) : null}

        <Input label="Notes" value={f.notes} onChangeText={set('notes')} multiline {...ro} />
        {editable ? <Button title={crop ? 'Save Changes' : 'Register Crop'} icon="leaf-outline" onPress={save} loading={busy} disabled={!!blockedBy} /> : null}
      </Card>

      {crop ? (
        <HarvestPanel
          crop={crop}
          profile={profile}
          canEdit={canEdit}
          canSell
          expenseTotal={cropExpenses
            .filter((e) => ['approved', 'processing', 'partial', 'processed', 'settled', 'paid'].includes(e.status))
            .reduce((s, e) => s + cropShare(e, cropId, spentAmount(e)), 0)}
          expenseIsPartial={profile.role !== 'admin'}
        />
      ) : null}
      {crop && canEdit && isActive ? (
        <Button title="Cancel Crop" variant="outline" onPress={() => changeStatus('cancelled')} disabled={busy} style={{ marginBottom: 12 }} />
      ) : null}

      {crop ? (
        <Card>
          <View style={[ui.row, { justifyContent: 'space-between', marginBottom: 6 }]}>
            <Text style={{ fontWeight: '700', color: colors.text, fontSize: 16 }}>
              {profile.role === 'admin' ? 'Crop expenses' : 'My expenses for this crop'}
            </Text>
            <Text style={{ fontWeight: '800', color: colors.text, fontSize: 16 }}>
              {money(
                (cropExpenses || [])
                  .filter((e) => ['approved', 'processing', 'partial', 'processed', 'settled', 'paid'].includes(e.status))
                  .reduce((s, e) => s + cropShare(e, cropId, spentAmount(e)), 0)
              )}
            </Text>
          </View>
          {(cropExpenses || []).some((e) => e.status === 'pending') ? (
            <Text style={{ color: colors.warning, marginBottom: 6 }}>
              + {money(cropExpenses.filter((e) => e.status === 'pending').reduce((s, e) => s + cropShare(e, cropId, Number(e.amount || 0)), 0))} awaiting approval
            </Text>
          ) : null}
          {crop.status === 'active' && profile.role !== 'admin' ? (
            <Button
              title="Add Expense for this Crop"
              icon="add"
              onPress={() => navigation.navigate('NewRequest', { cropId: crop.id })}
              style={{ marginVertical: 8 }}
            />
          ) : null}
          {(cropExpenses || []).length === 0 ? (
            <Text style={{ color: colors.muted }}>No expenses yet (seeds, fertilizer, labour, water…).</Text>
          ) : (
            cropExpenses.map((e) => (
              <ExpenseCard key={e.id} expense={e} showRequester={profile.role === 'admin'} hideCrop onPress={() => navigation.navigate('ExpenseDetail', { id: e.id })} />
            ))
          )}
        </Card>
      ) : null}


      {crop && profile.role === 'admin' ? (
        <Button
          title="Delete Crop"
          icon="trash-outline"
          variant="danger"
          style={{ marginTop: 6 }}
          disabled={busy}
          onPress={() =>
            Alert.alert(`Delete ${crop.cropName}?`, 'This permanently deletes the crop. Expenses already recorded keep the crop name.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: () =>
                  deleteCrop(crop.id)
                    .then(() => navigation.goBack())
                    .catch((err) => Alert.alert('Error', err.message)),
              },
            ])
          }
        />
      ) : null}
    </Screen>
  );
}
