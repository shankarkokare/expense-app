import React from 'react';
import { View, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useBankTxns } from '../../hooks';
import { APP_BUILD } from '../../version';
import { Screen, Card } from '../../components/ui';
import { colors } from '../../theme';

function Row({ icon, color, title, sub, badge, onPress }) {
  return (
    <Card onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center' }}>
      <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: color + '1A', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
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

// "More" for supervisors and users: everything that isn't a Home quick action
export default function MoreScreen({ navigation }) {
  const { profile } = useAuth();
  const isSup = profile.role === 'supervisor';
  const bank = useBankTxns(profile) || [];
  const go = (n, p) => navigation.navigate(n, p);
  return (
    <Screen narrow>
      <Row icon="call-outline" color="#1B7F5A" title="Call admin" sub="Voice call, or video on WhatsApp" onPress={() => go('People')} />
      <Row icon="pie-chart-outline" color="#2D6CDF" title="Reports" sub="Spending charts, totals and PDFs" onPress={() => go('Reports')} />
      {isSup ? <Row icon="swap-horizontal-outline" color="#0E8C8C" title="Settlements & advance" sub="What admin owes you, advance balance" onPress={() => go('Settlements')} /> : null}
      <Row icon="card-outline" color="#00897B" title="Bank SMS transactions" sub="Debits turned into expenses" badge={bank.filter((t) => t.status === 'pending').length} onPress={() => go('Bank')} />
      {isSup ? <Row icon="list-outline" color="#D98A00" title="Dropdown lists" sub="Items, vendors, share names and more" onPress={() => go('MasterLists')} /> : null}
      <Row icon="person-circle-outline" color={colors.primary} title="My Profile" onPress={() => go('Profile')} />
      <Text style={{ color: colors.muted, fontSize: 12, textAlign: 'center', marginTop: 8 }}>App build {APP_BUILD}</Text>
    </Screen>
  );
}
