import React, { useState } from 'react';
import { View, Alert, Switch } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useUsers } from '../../hooks';
import { setUserStatus, setSupervisorUsers, setInvestAccess } from '../../services/db';
import { setLoanAccess, setMoneyAccess } from '../../services/plan';
import { Screen, Grid, Card, Chips, Badge, Button, Empty, Loader, styles as ui } from '../../components/ui';
import { colors, USER_STATUS } from '../../theme';
import { fmtDate } from '../../utils/format';

const TABS = [
  { key: 'pending', label: 'Awaiting Approval' },
  { key: 'supervisor', label: 'Supervisors' },
  { key: 'user', label: 'Users' },
];

// Supervisor: choose the users they can raise requests for
function SupervisorAccess({ sup, allUsers }) {
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(sup.managedUsers || []);
  const [busy, setBusy] = useState(false);
  const candidates = allUsers.filter((x) => x.role === 'user' && x.status === 'approved');
  const names = (sup.managedUsers || []).map((id) => sup.managedUserNames?.[id]).filter(Boolean);

  const save = async () => {
    setBusy(true);
    try {
      await setSupervisorUsers(sup.id, candidates.filter((x) => sel.includes(x.id)));
      setOpen(false);
    } catch (e) {
      Alert.alert('Error', e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border }}>
      <Text style={{ color: colors.muted, fontSize: 13 }}>
        Can raise requests for: <Text style={{ color: colors.text, fontWeight: '600' }}>{names.length ? names.join(', ') : 'no users yet'}</Text>
      </Text>
      {open ? (
        <View style={{ marginTop: 8 }}>
          {candidates.length ? (
            <Chips options={candidates.map((x) => ({ key: x.id, label: x.name, icon: 'person-outline' }))} value={sel} onChange={setSel} multi scroll={false} />
          ) : (
            <Text style={{ color: colors.muted, marginBottom: 8 }}>No active users to grant.</Text>
          )}
          <View style={ui.row}>
            <Button small title="Save" icon="checkmark" loading={busy} onPress={save} style={{ marginRight: 8 }} />
            <Button small variant="outline" title="Cancel" onPress={() => { setSel(sup.managedUsers || []); setOpen(false); }} />
          </View>
        </View>
      ) : (
        <Button small variant="light" icon="people-outline" title="Grant users" onPress={() => setOpen(true)} style={{ marginTop: 8, alignSelf: 'flex-start' }} />
      )}
    </View>
  );
}

function UserCard({ u, allUsers }) {
  const [busy, setBusy] = useState(false);
  const change = (status, verb) =>
    Alert.alert(`${verb} ${u.name}?`, '', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: verb,
        style: status === 'approved' ? 'default' : 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            await setUserStatus(u.id, status);
          } catch (e) {
            Alert.alert('Error', e.message);
          } finally {
            setBusy(false);
          }
        },
      },
    ]);

  return (
    <Card>
      <View style={[ui.row, { justifyContent: 'space-between' }]}>
        <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text, flex: 1 }}>{u.name}</Text>
        <Badge meta={USER_STATUS[u.status]} />
      </View>
      <Text style={{ color: colors.muted, marginTop: 4 }}>
        {u.email}{'  '}
        <Text style={{ color: u.emailVerified ? colors.primary : colors.warning, fontWeight: '600' }}>
          {u.emailVerified ? '✓ verified' : '• email not verified'}
        </Text>
      </Text>
      <Text style={{ color: colors.muted, marginTop: 2 }}>
        {u.role === 'supervisor' ? 'Supervisor' : 'User'} · {u.phone || 'No phone'} · Joined {fmtDate(u.createdAt)}
      </Text>
      <View style={[ui.row, { marginTop: 12 }]}>
        {u.status !== 'approved' ? (
          <Button small title={u.status === 'pending' ? 'Approve' : 'Re-activate'} icon="checkmark" loading={busy} onPress={() => change('approved', 'Approve')} style={{ marginRight: 8 }} />
        ) : null}
        {u.status === 'pending' ? (
          <Button small variant="danger" title="Reject" icon="close" disabled={busy} onPress={() => change('rejected', 'Reject')} />
        ) : null}
        {u.status === 'approved' ? (
          <Button small variant="outline" title="Disable" icon="lock-closed-outline" loading={busy} onPress={() => change('disabled', 'Disable')} />
        ) : null}
      </View>
      {u.status === 'approved' ? (
        <View style={[ui.row, { marginTop: 12, backgroundColor: '#F2EEFC', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 }]}>
          <Ionicons name="trending-up" size={18} color="#5E35B1" style={{ marginRight: 8 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700', color: colors.text }}>Investments access</Text>
            <Text style={{ fontSize: 11, color: colors.muted }}>{u.investAccess ? 'Sees and manages all share & gold entries' : 'Investments hidden for this person'}</Text>
          </View>
          <Switch
            value={!!u.investAccess}
            onValueChange={(on) => setInvestAccess(u.id, on).catch((e) => Alert.alert('Could not change', e.message))}
            trackColor={{ true: '#5E35B1', false: '#D5DBD8' }}
            thumbColor="#fff"
          />
        </View>
      ) : null}
      {u.status === 'approved' ? (
        <View style={[ui.row, { marginTop: 8, backgroundColor: '#EEF1EF', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 }]}>
          <Ionicons name="business-outline" size={18} color="#3C4A43" style={{ marginRight: 8 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700', color: colors.text }}>Loans access</Text>
            <Text style={{ fontSize: 11, color: colors.muted }}>{u.loanAccess ? 'Sees and manages all bank loans' : 'Loans hidden for this person'}</Text>
          </View>
          <Switch value={!!u.loanAccess} onValueChange={(on) => setLoanAccess(u.id, on).catch((e) => Alert.alert('Could not change', e.message))} trackColor={{ true: '#3C4A43', false: '#D5DBD8' }} thumbColor="#fff" />
        </View>
      ) : null}
      {u.role === 'user' && u.status === 'approved' ? (
        <View style={[ui.row, { marginTop: 8, backgroundColor: '#E0F7FA', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 }]}>
          <Ionicons name="wallet-outline" size={18} color="#00838F" style={{ marginRight: 8 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700', color: colors.text }}>Money access</Text>
            <Text style={{ fontSize: 11, color: colors.muted }}>{u.moneyAccess ? 'Sees Money: lent, borrowed, received funds, pocket money' : 'Money hidden for this person'}</Text>
          </View>
          <Switch value={!!u.moneyAccess} onValueChange={(on) => setMoneyAccess(u.id, on).catch((e) => Alert.alert('Could not change', e.message))} trackColor={{ true: '#00838F', false: '#D5DBD8' }} thumbColor="#fff" />
        </View>
      ) : null}
      {u.role === 'supervisor' && u.status === 'approved' ? <SupervisorAccess sup={u} allUsers={allUsers} /> : null}
    </Card>
  );
}

export default function AdminUsers() {
  const users = useUsers();
  const [tab, setTab] = useState('pending');
  if (!users) return <Loader />;

  const others = users.filter((u) => u.role !== 'admin');
  const list = tab === 'pending' ? others.filter((u) => u.status === 'pending') : others.filter((u) => u.role === tab && u.status !== 'pending');

  return (
    <Screen>
      <Chips options={TABS} value={tab} onChange={setTab} />
      {list.length === 0 ? (
        <Empty icon="people-outline" text={tab === 'pending' ? 'No accounts waiting for approval.' : 'No accounts yet.'} />
      ) : (
        <Grid items={list} keyExtractor={(u) => u.id} renderItem={(u) => <UserCard u={u} allUsers={users} />} />
      )}
    </Screen>
  );
}
