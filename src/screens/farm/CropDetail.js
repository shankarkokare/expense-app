import React, { useLayoutEffect } from 'react';
import { View } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useFarms, useCrops, useExpenses } from '../../hooks';
import { Screen, Card, Button, Empty, Loader, Title, styles as ui } from '../../components/ui';
import ExpenseCard from '../../components/ExpenseCard';
import { colors, CROP_STATUS } from '../../theme';
import { fmtArea, fmtDate, money, spentAmount, diffDays, todayISO } from '../../utils/format';
import { saleSummary, cropStage } from '../../utils/cropSales';

const COUNTED = ['approved', 'processing', 'partial', 'review', 'processed', 'settled', 'paid'];

// One crop: where it stands, its expenses, and a button to add an expense for it
export default function CropDetail({ route, navigation }) {
  const { cropId } = route.params;
  const { profile } = useAuth();
  const farms = useFarms();
  const crops = useCrops();
  const expenses = useExpenses(profile);
  const crop = crops?.find((c) => c.id === cropId);
  const farm = crop && farms?.find((f) => f.id === crop.farmId);
  const isAdmin = profile.role === 'admin';

  useLayoutEffect(() => {
    navigation.setOptions({ title: crop ? crop.cropName : 'Crop' });
  }, [navigation, crop]);

  if (!crops || !farms || !expenses) return <Loader />;
  if (!crop) return <Screen><Empty text="Crop not found." /></Screen>;

  const stage = cropStage(crop);
  const st = CROP_STATUS[stage] || CROP_STATUS.active;
  const mine = expenses.filter((e) => e.cropId === cropId || (e.cropIds || []).includes(cropId));
  const spent = mine.filter((e) => COUNTED.includes(e.status)).reduce((t, e) => t + spentAmount(e), 0);
  const sale = saleSummary(crop);
  const day = crop.status === 'active' && crop.startDate ? Math.max(1, diffDays(crop.startDate, todayISO()) + 1) : null;

  return (
    <Screen narrow>
      <View style={{ backgroundColor: st.color, borderRadius: 24, padding: 20, marginBottom: 16, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', right: -30, top: -40, width: 130, height: 130, borderRadius: 65, backgroundColor: 'rgba(255,255,255,0.12)' }} />
        <View style={ui.row}>
          <View style={{ backgroundColor: 'rgba(255,255,255,0.22)', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 }}>
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>{st.label}</Text>
          </View>
          <View style={{ flex: 1 }} />
          {day ? <Text style={{ color: 'rgba(255,255,255,0.9)', fontSize: 12 }}>Day {day}</Text> : null}
        </View>
        <Text style={{ color: '#fff', fontSize: 26, fontWeight: '800', marginTop: 12 }}>{crop.cropName}</Text>
        <Text style={{ color: 'rgba(255,255,255,0.9)', fontSize: 13 }}>
          {farm ? farm.name : crop.farmName}
          {crop.area ? ` · ${fmtArea(crop.area, farm ? farm.unit : crop.unit)}` : ''}
          {crop.startDate ? ` · sown ${fmtDate(crop.startDate)}` : ''}
        </Text>
        <View style={{ flexDirection: 'row', marginTop: 16 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 11 }}>Spent</Text>
            <Text style={{ color: '#fff', fontSize: 18, fontWeight: '800' }}>{money(spent)}</Text>
          </View>
          {sale.revenue ? (
            <View style={{ flex: 1 }}>
              <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 11 }}>Sold</Text>
              <Text style={{ color: '#fff', fontSize: 18, fontWeight: '800' }}>{money(sale.revenue)}</Text>
            </View>
          ) : null}
          <View style={{ flex: 1 }}>
            <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 11 }}>Expenses</Text>
            <Text style={{ color: '#fff', fontSize: 18, fontWeight: '800' }}>{mine.length}</Text>
          </View>
        </View>
      </View>

      {crop.status === 'active' || stage === 'sell_awaiting' ? (
        <Button title="Add expense for this crop" icon="add" onPress={() => navigation.navigate('NewRequest', { cropId })} />
      ) : null}
      <Button
        title={stage === 'active' ? 'Edit, harvest or sell crop' : 'Crop details & sales'}
        icon="create-outline"
        variant="outline"
        style={{ marginTop: 8 }}
        onPress={() => navigation.navigate('CropForm', { cropId })}
      />

      <Title>Expenses for this crop</Title>
      {mine.length === 0 ? (
        <Empty icon="receipt-outline" text="No expenses for this crop yet." />
      ) : (
        mine.map((e) => <ExpenseCard key={e.id} expense={e} showRequester={isAdmin} hideCrop onPress={() => navigation.navigate('ExpenseDetail', { id: e.id })} />)
      )}
    </Screen>
  );
}
