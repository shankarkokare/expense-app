// Home for users (role "user"), layout C: a 3×3 grid of large picture tiles.
// Speak-your-expense sits in the centre with Call admin above it; Loans and Money appear only when the admin allows them.
import React from 'react';
import { View, TouchableOpacity, ScrollView, Alert, useWindowDimensions } from 'react-native';
import { Text } from '../../i18n/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useExpenses, useAdminContact } from '../../hooks';
import { useCalls } from '../../components/CallProvider';
import { voiceCall } from '../../utils/call';
import { canLoans, canMoney } from '../../utils/access';
import { Loader } from '../../components/ui';
import { getLang } from '../../i18n';
import { TYPES, statusLook } from './simpleShared';

const G = '#1B7F5A';
const DK = '#0E5E43';
const BLUE = '#2D6CDF';
const initialsOf = (n) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

export default function SimpleHome({ navigation }) {
  const { profile } = useAuth();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const expenses = useExpenses(profile);
  const admin = useAdminContact(true);
  const { startCall } = useCalls();
  const lang = getLang();
  const L = (en, mr) => (lang === 'mr' ? mr : en);
  if (!expenses) return <Loader />;

  const mine = expenses.filter((e) => e.requestedBy === profile.id || e.raisedBy === profile.id);
  const count = (g) => mine.filter((e) => statusLook(e).group === g).length;
  const h = new Date().getHours();
  const hello = h < 12 ? L('Good morning', 'सुप्रभात') : h < 17 ? L('Good afternoon', 'शुभ दुपार') : L('Good evening', 'शुभ संध्याकाळ');
  const type = (k) => TYPES.find((t) => t.key === k);
  // a picture opens the expense screens without voice; the microphone starts voice
  const start = (category, voice) => navigation.navigate('SimpleExpense', { category: category || null, voice: !!voice });
  const callAdmin = () => {
    if (!admin) return Alert.alert(L('Call admin', 'ॲडमिनला कॉल'), L('The admin has not shared a phone number yet.', 'ॲडमिनने अजून फोन क्रमांक दिलेला नाही.'));
    if (admin.uid) return startCall({ id: admin.uid, name: admin.name }, 'voice');
    if (admin.phone) return voiceCall(admin.phone, admin.name);
  };

  const gap = 10;
  const cell = Math.floor((width - 32 - gap * 2) / 3);
  const Tile = ({ emoji, label, color, bg, onPress }) => (
    <TouchableOpacity activeOpacity={0.85} onPress={onPress} style={{ width: cell, height: cell, borderRadius: 24, backgroundColor: bg, borderWidth: 2, borderColor: color + '33', alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: Math.round(cell * 0.46), lineHeight: Math.round(cell * 0.56) }}>{emoji}</Text>
      <Text style={{ fontSize: 16, fontWeight: '800', color, marginTop: 2 }} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
  const Action = ({ icon, label, color, onPress, onLongPress }) => (
    <TouchableOpacity activeOpacity={0.85} onPress={onPress} onLongPress={onLongPress} style={{ width: cell, height: cell, borderRadius: 24, backgroundColor: color, alignItems: 'center', justifyContent: 'center', elevation: 6, shadowColor: color, shadowOpacity: 0.4, shadowRadius: 10 }}>
      <Ionicons name={icon} size={Math.round(cell * 0.36)} color="#fff" />
      <Text style={{ fontSize: 13, fontWeight: '800', color: '#fff', textAlign: 'center', marginTop: 4, lineHeight: 16 }}>{label}</Text>
    </TouchableOpacity>
  );
  const T = (k) => {
    const t = type(k);
    return <Tile key={k} emoji={t.emoji} label={L(t.en, t.mr)} color={t.color} bg={t.bg} onPress={() => start(k, false)} />;
  };
  const extra = [
    canLoans(profile) ? <Tile key="loans" emoji="🏦" label={L('Loans', 'कर्जे')} color="#6D4C41" bg="#EFEBE9" onPress={() => navigation.navigate('SimpleLoan')} /> : null,
    canMoney(profile) ? <Tile key="money" emoji="👛" label={L('Money', 'पैसे')} color="#00838F" bg="#E0F7FA" onPress={() => navigation.navigate('SimpleMoney')} /> : null,
  ].filter(Boolean);
  const rows = [
    [T('farm'), <Action key="call" icon="call" label={L('Call admin', 'ॲडमिनला\nकॉल')} color={BLUE} onPress={callAdmin} onLongPress={() => admin && admin.phone && voiceCall(admin.phone, admin.name)} />, T('home')],
    [T('event'), <Action key="mic" icon="mic" label={L('Speak your\nexpense', 'बोलून\nखर्च सांगा')} color={DK} onPress={() => start(null, true)} />, T('personal')],
    [T('other'), ...extra],
  ];

  return (
    <View style={{ flex: 1, backgroundColor: '#F2F6F4' }}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 30 }}>
        <View style={{ backgroundColor: G, paddingTop: insets.top + 14, paddingHorizontal: 20, paddingBottom: 20, borderBottomLeftRadius: 30, borderBottomRightRadius: 30, flexDirection: 'row', alignItems: 'center' }}>
          <TouchableOpacity onPress={() => navigation.navigate('Profile')} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
            <Text style={{ color: G, fontWeight: '800', fontSize: 17 }}>{initialsOf(profile.name)}</Text>
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#D6F5E6', fontSize: 13 }}>{hello} 🙏</Text>
            <Text style={{ color: '#fff', fontSize: 21, fontWeight: '800' }} numberOfLines={1}>{profile.name}</Text>
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 16 }}>
          {rows.map((r, i) => (
            <View key={i} style={{ flexDirection: 'row', justifyContent: r.length === 3 ? 'space-between' : 'flex-start', gap: r.length === 3 ? 0 : gap, marginBottom: gap }}>
              {r}
            </View>
          ))}
        </View>

        {/* my expenses, in pictures */}
        <TouchableOpacity activeOpacity={0.85} onPress={() => navigation.navigate('My Requests')} style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginTop: 6 }}>
          <Text style={{ fontSize: 15, fontWeight: '800', color: '#1A1F1C', marginRight: 8 }}>{L('My expenses', 'माझे खर्च')}</Text>
          {[
            ['⏳', count('wait'), '#E65100'],
            ['✅', count('ok'), G],
            ['💰', count('paid'), BLUE],
          ].map(([e, n, c]) => (
            <View key={e} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff', borderRadius: 14, paddingVertical: 8, marginLeft: 6, elevation: 1 }}>
              <Text style={{ fontSize: 18, marginRight: 5 }}>{e}</Text>
              <Text style={{ fontSize: 17, fontWeight: '800', color: c }}>{n}</Text>
            </View>
          ))}
          <Ionicons name="chevron-forward" size={18} color="#9AA39F" style={{ marginLeft: 4 }} />
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}
