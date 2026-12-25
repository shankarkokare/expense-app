// Home for users (role "user"): one big "speak your expense" button, four picture tiles, my expenses in pictures.
import React from 'react';
import { View, TouchableOpacity, ScrollView } from 'react-native';
import { Text } from '../../i18n/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useExpenses, useAdminContact } from '../../hooks';
import CallButtons from '../../components/CallButtons';
import { Loader } from '../../components/ui';
import { money, expTitle } from '../../utils/format';
import { say, rupeesText } from '../../services/voice';
import { getLang } from '../../i18n';
import { TYPES, statusLook, itemEmoji } from './simpleShared';

const G = '#1B7F5A';
const DK = '#0E5E43';
const initialsOf = (n) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

export default function SimpleHome({ navigation }) {
  const { profile } = useAuth();
  const insets = useSafeAreaInsets();
  const expenses = useExpenses(profile);
  const admin = useAdminContact(true);
  const lang = getLang();
  const L = (en, mr) => (lang === 'mr' ? mr : en);
  if (!expenses) return <Loader />;
  const mine = expenses.filter((e) => e.requestedBy === profile.id || e.raisedBy === profile.id).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  const count = (g) => mine.filter((e) => statusLook(e).group === g).length;
  const h = new Date().getHours();
  const hello = h < 12 ? L('Good morning', 'सुप्रभात') : h < 17 ? L('Good afternoon', 'शुभ दुपार') : L('Good evening', 'शुभ संध्याकाळ');
  // the microphone starts voice; a picture opens the same screens without voice
  const start = (category, voice) => navigation.navigate('SimpleExpense', { category: category || null, voice: !!voice });
  const speakStatus = (e) => {
    const s = statusLook(e);
    say(`${expTitle(e)}, ${rupeesText(e.amount, lang)}. ${L(s.en, s.mr)}.`, lang);
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#F2F6F4' }}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 30 }}>
        <View style={{ backgroundColor: G, paddingTop: insets.top + 14, paddingHorizontal: 20, paddingBottom: 20, borderBottomLeftRadius: 30, borderBottomRightRadius: 30, flexDirection: 'row', alignItems: 'center' }}>
          <TouchableOpacity onPress={() => navigation.navigate('Profile')} style={{ width: 50, height: 50, borderRadius: 25, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
            <Text style={{ color: G, fontWeight: '800', fontSize: 17 }}>{initialsOf(profile.name)}</Text>
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#D6F5E6', fontSize: 13 }}>{hello} 🙏</Text>
            <Text style={{ color: '#fff', fontSize: 21, fontWeight: '800' }} numberOfLines={1}>{profile.name}</Text>
          </View>
          {admin ? (
            <View style={{ backgroundColor: '#fff', borderRadius: 24, padding: 4 }}>
              <CallButtons uid={admin.uid} phone={admin.phone} name={admin.name} />
            </View>
          ) : null}
        </View>

        {/* the big microphone */}
        <TouchableOpacity activeOpacity={0.85} onPress={() => start(null, true)} style={{ alignItems: 'center', marginTop: 22 }}>
          <View style={{ width: 190, height: 190, borderRadius: 95, backgroundColor: '#34C08F22', alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 150, height: 150, borderRadius: 75, backgroundColor: DK, alignItems: 'center', justifyContent: 'center', borderWidth: 5, borderColor: '#fff', elevation: 10, shadowColor: G, shadowOpacity: 0.4, shadowRadius: 16 }}>
              <Ionicons name="mic" size={66} color="#fff" />
            </View>
          </View>
          <Text style={{ fontSize: 23, fontWeight: '800', color: '#1A1F1C', marginTop: 4 }}>{L('Speak your expense', 'बोलून खर्च सांगा')}</Text>
          <Text style={{ fontSize: 14, color: '#6B7570' }}>{L('Tap and speak', 'टॅप करा आणि बोला')}</Text>
        </TouchableOpacity>

        <View style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: 20, marginTop: 18, marginBottom: 12 }}>
          <View style={{ flex: 1, height: 1, backgroundColor: '#DCE3DF' }} />
          <Text style={{ marginHorizontal: 10, color: '#6B7570', fontWeight: '700' }}>{L('or tap a picture', 'किंवा चित्रावर टॅप करा')}</Text>
          <View style={{ flex: 1, height: 1, backgroundColor: '#DCE3DF' }} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', paddingHorizontal: 20 }}>
          {TYPES.map((t) => (
            <TouchableOpacity key={t.key} activeOpacity={0.85} onPress={() => start(t.key)} style={{ width: t.wide ? '100%' : '48%', flexDirection: t.wide ? 'row' : 'column', justifyContent: 'center', backgroundColor: t.bg, borderRadius: 24, borderWidth: 2, borderColor: t.color + '33', alignItems: 'center', paddingVertical: t.wide ? 12 : 16, marginBottom: 12 }}>
              <Text style={{ fontSize: t.wide ? 32 : 44, marginRight: t.wide ? 10 : 0 }}>{t.emoji}</Text>
              <Text style={{ fontSize: 20, fontWeight: '800', color: t.color }}>{L(t.en, t.mr)}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginHorizontal: 20, marginTop: 10 }}>
          <Text style={{ fontSize: 18, fontWeight: '800', color: '#1A1F1C' }}>{L('My expenses', 'माझे खर्च')}</Text>
          <TouchableOpacity onPress={() => navigation.navigate('My Requests')} hitSlop={10}>
            <Text style={{ color: G, fontWeight: '800' }}>{L('See all ›', 'सर्व पहा ›')}</Text>
          </TouchableOpacity>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginHorizontal: 20, marginTop: 10 }}>
          {[
            ['⏳', L('Waiting', 'वाट पाहत आहे'), '#E65100', count('wait')],
            ['✅', L('Approved', 'मंजूर'), G, count('ok')],
            ['💰', L('Paid', 'पैसे दिले'), '#2D6CDF', count('paid')],
          ].map(([e, l, c, n]) => (
            <View key={l} style={{ flex: 1, backgroundColor: '#fff', borderRadius: 18, paddingVertical: 10, alignItems: 'center', elevation: 1 }}>
              <Text style={{ fontSize: 24 }}>{e}</Text>
              <Text style={{ fontSize: 21, fontWeight: '800', color: c }}>{n}</Text>
              <Text style={{ fontSize: 11, color: '#6B7570' }} numberOfLines={1}>{l}</Text>
            </View>
          ))}
        </View>
        <View style={{ marginHorizontal: 20, marginTop: 12 }}>
          {mine.slice(0, 5).map((e) => {
            const s = statusLook(e);
            return (
              <TouchableOpacity key={e.id} activeOpacity={0.85} onPress={() => navigation.navigate('ExpenseDetail', { id: e.id })} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 20, padding: 12, marginBottom: 8, borderLeftWidth: 6, borderLeftColor: s.color }}>
                <Text style={{ fontSize: 28, marginRight: 10 }}>{TYPES.find((t) => t.key === e.category)?.emoji || itemEmoji(e.title)}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '800', fontSize: 16, color: '#1A1F1C' }} numberOfLines={1}>{expTitle(e)}</Text>
                  <Text style={{ fontWeight: '800', fontSize: 13, color: s.color }}>{s.emoji} {L(s.en, s.mr)}</Text>
                </View>
                <Text style={{ fontWeight: '800', fontSize: 16, color: '#1A1F1C', marginRight: 8 }}>{money(e.amount)}</Text>
                <TouchableOpacity onPress={() => speakStatus(e)} hitSlop={8} style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: '#F1F5F2', alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="volume-high" size={18} color={G} />
                </TouchableOpacity>
              </TouchableOpacity>
            );
          })}
          {mine.length === 0 ? <Text style={{ color: '#6B7570', textAlign: 'center', marginTop: 8 }}>{L('No expenses yet. Tap the microphone to add one.', 'अजून खर्च नाहीत. खर्च सांगण्यासाठी माइकवर टॅप करा.')}</Text> : null}
        </View>
      </ScrollView>
    </View>
  );
}
