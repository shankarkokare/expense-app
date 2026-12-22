import React from 'react';
import { View } from 'react-native';
import { Text } from '../../i18n/Text';
import { useAuth } from '../../context/AuthContext';
import { useUsers, useAdminContact } from '../../hooks';
import CallButtons from '../../components/CallButtons';
import { Screen, Empty, Loader } from '../../components/ui';
import { colors } from '../../theme';

const COLORS = ['#1B7F5A', '#2D6CDF', '#D81B60', '#F4511E', '#7B4DD6', '#0E7C9C'];
const ROLE = { admin: 'Admin', supervisor: 'Supervisor', user: 'User' };
const initials = (n) =>
  (n || '?')
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

function Person({ p, i }) {
  const c = COLORS[i % COLORS.length];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 18, padding: 12, marginBottom: 12, shadowColor: '#0B3D2A', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2 }}>
      <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: c, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
        <Text style={{ color: '#fff', fontWeight: '800' }}>{initials(p.name)}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '800', color: colors.text, fontSize: 15 }}>{p.name}</Text>
        <Text style={{ color: colors.muted, fontSize: 12 }}>
          {ROLE[p.role] || p.role}
          {p.phone ? ` · ${p.phone}` : ' · no phone yet'}
        </Text>
      </View>
      <CallButtons uid={p.id} phone={p.phone} name={p.name} />
    </View>
  );
}

// Call or video call: admin sees everyone; others see the admin
export default function PeopleScreen() {
  const { profile } = useAuth();
  const isAdmin = profile.role === 'admin';
  const users = useUsers(isAdmin);
  const admin = useAdminContact(!isAdmin);
  if (isAdmin ? !users : admin === undefined) return <Loader />;
  const list = isAdmin
    ? users.filter((u) => u.id !== profile.id && u.status === 'approved').sort((a, b) => (a.role === b.role ? (a.name || '').localeCompare(b.name || '') : a.role === 'supervisor' ? -1 : 1))
    : admin
    ? [{ id: admin.uid, name: admin.name, phone: admin.phone, role: 'admin' }]
    : [];
  return (
    <Screen narrow>
      <Text style={{ color: colors.muted, marginBottom: 16 }}>
        Call uses your phone. Video opens their WhatsApp chat; tap the camera there to start the video call.
      </Text>
      {list.length ? list.map((p, i) => <Person key={p.id} p={p} i={i} />) : <Empty icon="call-outline" text={isAdmin ? 'No approved people yet.' : 'The admin has not shared a phone number yet.'} />}
    </Screen>
  );
}
