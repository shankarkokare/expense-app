import React from 'react';
import { View, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useUsers, useVendors, useInbox, useBankTxns, useExpenses } from '../../hooks';
import { money, spentAmount } from '../../utils/format';
import { APP_BUILD } from '../../version';
import { Screen, Card, styles as ui } from '../../components/ui';
import { colors } from '../../theme';

function Row({ icon, color, title, sub, badge, onPress }) {
  return (
    <Card onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center' }}>
      <View style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: color + '1A', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
        <Ionicons name={icon} size={22} color={color} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '700', color: colors.text, fontSize: 16 }}>{title}</Text>
        {sub ? <Text style={{ color: colors.muted, fontSize: 13 }}>{sub}</Text> : null}
      </View>
      {badge ? (
        <View style={{ backgroundColor: colors.danger, borderRadius: 12, minWidth: 24, paddingHorizontal: 7, height: 24, alignItems: 'center', justifyContent: 'center', marginRight: 6 }}>
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>{badge}</Text>
        </View>
      ) : null}
      <Ionicons name="chevron-forward" size={20} color={colors.muted} />
    </Card>
  );
}

// Admin "More" tab: management screens that don't need their own tab
export default function AdminMore({ navigation }) {
  const { profile } = useAuth();
  const users = useUsers() || [];
  const vendors = useVendors() || [];
  const inbox = useInbox() || [];
  const bank = useBankTxns(profile) || [];
  const pendingUsers = users.filter((u) => u.status === 'pending').length;
  const expenses = useExpenses(profile) || [];
  const toSettle = expenses.filter((e) => e.status === 'processed');

  return (
    <Screen narrow>
      <Row
        icon="swap-horizontal-outline"
        color="#0E8C8C"
        title="Settlements"
        sub={toSettle.length ? `${money(toSettle.reduce((t, e) => t + spentAmount(e), 0))} to reimburse supervisors` : 'Nothing pending to settle'}
        badge={toSettle.length}
        onPress={() => navigation.navigate('Settlements')}
      />
      <Row icon="call-outline" color="#1B7F5A" title="People & calls" sub="Call or video call anyone" onPress={() => navigation.navigate('People')} />
      <Row icon="alarm-outline" color="#5E35B1" title="Reminders" sub="For you, or set for users & supervisors" onPress={() => navigation.navigate('Reminders')} />
      <Row icon="analytics-outline" color="#2D6CDF" title="Insights" sub="Dashboard, spending charts and totals" onPress={() => navigation.navigate('Dashboard')} />
      <Row icon="pie-chart-outline" color="#3949AB" title="Reports" sub="Spending by category, person and month" onPress={() => navigation.navigate('Reports')} />
      <Row icon="wallet-outline" color="#1B7F5A" title="Supervisor funds" sub="Give advances · see balances" onPress={() => navigation.navigate('SupervisorFunds')} />
      <Row icon="people-outline" color={colors.info} title="Users & Supervisors" sub={`${users.length - 1 > 0 ? users.length - 1 : 0} accounts`} badge={pendingUsers} onPress={() => navigation.navigate('Users')} />
      <Row icon="list-outline" color="#D98A00" title="Dropdown lists" sub="Farm types · fertilizers · children · expense items" onPress={() => navigation.navigate('MasterLists')} />
      <Row icon="storefront-outline" color="#7B4DD6" title="Vendors" sub={`${vendors.length} onboarded`} onPress={() => navigation.navigate('Vendors')} />
      <Row icon="card-outline" color="#00897B" title="Bank SMS transactions" sub="Review & approve" badge={bank.filter((t) => t.status === 'pending').length} onPress={() => navigation.navigate('Bank')} />
      <Row icon="logo-whatsapp" color="#25D366" title="WhatsApp bills to match" badge={inbox.length} onPress={() => navigation.navigate('WhatsAppInbox')} />
      <Row icon="person-circle-outline" color={colors.primary} title="My Profile" onPress={() => navigation.navigate('Profile')} />
      <Text style={{ color: colors.muted, fontSize: 12, textAlign: 'center', marginTop: 8 }}>App build {APP_BUILD}</Text>
    </Screen>
  );
}
