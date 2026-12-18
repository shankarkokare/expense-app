import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useExpenses, useBankTxns, useUsers, useSettlements, useFundTxns, useEvents, useInbox, useReminders } from '../../hooks';
import { todayISO } from '../../utils/format';
import { Screen, Loader, Title, useLayout } from '../../components/ui';
import ExpenseCard from '../../components/ExpenseCard';
import { openAssistant } from '../../services/voice';
import { fundSummary } from '../../utils/funds';
import { colors, CATEGORIES } from '../../theme';
import { money, spentAmount, expDate } from '../../utils/format';
import { goTo } from '../../navigation/navRef';

const COUNTED = ['approved', 'processing', 'partial', 'processed', 'settled', 'paid'];
const ROLE = { admin: 'Admin', supervisor: 'Supervisor', user: 'Member' };

function greetingEn() {
  const h = new Date().getHours();
  return h >= 4 && h < 12 ? 'Good morning' : h >= 12 && h < 17 ? 'Good afternoon' : 'Good evening';
}

function Hero({ profile }) {
  const initials = (profile.name || '?')
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <View style={{ backgroundColor: colors.primary, borderRadius: 28, padding: 20, marginBottom: 16, overflow: 'hidden' }}>
      <View style={{ position: 'absolute', right: -50, top: -60, width: 200, height: 200, borderRadius: 100, backgroundColor: 'rgba(255,255,255,0.09)' }} />
      <View style={{ position: 'absolute', right: 60, bottom: -70, width: 150, height: 150, borderRadius: 75, backgroundColor: 'rgba(255,255,255,0.06)' }} />
      <View style={{ position: 'absolute', left: -30, bottom: -40, width: 90, height: 90, borderRadius: 45, backgroundColor: 'rgba(255,179,0,0.18)' }} />
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 13 }}>{today}</Text>
          <Text style={{ color: '#fff', fontSize: 24, fontWeight: '800', marginTop: 4 }}>{greetingEn()},</Text>
          <Text style={{ color: '#fff', fontSize: 24, fontWeight: '800' }} numberOfLines={1}>
            {(profile.name || '').split(' ')[0]} 👋
          </Text>
        </View>
        <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'rgba(255,255,255,0.5)' }}>
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 18 }}>{initials}</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 16 }}>
        <View style={{ backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5, marginRight: 8 }}>
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>{ROLE[profile.role] || profile.role}</Text>
        </View>
        <View style={{ flex: 1 }} />
        <TouchableOpacity onPress={openAssistant} activeOpacity={0.85} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 22, paddingHorizontal: 14, paddingVertical: 9 }}>
          <Ionicons name="mic" size={18} color={colors.primary} style={{ marginRight: 6 }} />
          <Text style={{ color: colors.primary, fontWeight: '800' }}>Voice assistant</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// Colourful "needs your attention" card
function Attention({ icon, color, value, label, onPress }) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} style={{ flex: 1, minWidth: 150, margin: 5, backgroundColor: '#fff', borderRadius: 20, padding: 14, borderWidth: 1, borderColor: color + '33', overflow: 'hidden', shadowColor: color, shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 3 }}>
      <View style={{ position: 'absolute', right: -14, top: -14, width: 60, height: 60, borderRadius: 30, backgroundColor: color + '18' }} />
      <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: color, alignItems: 'center', justifyContent: 'center', marginBottom: 10 }}>
        <Ionicons name={icon} size={20} color="#fff" />
      </View>
      <Text style={{ fontSize: 22, fontWeight: '800', color }}>{value}</Text>
      <Text style={{ color: colors.muted, fontSize: 13, marginTop: 2 }} numberOfLines={2}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

function Action({ icon, color, label, onPress, width }) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.8} style={{ width, alignItems: 'center', marginBottom: 16 }}>
      <View style={{ width: 58, height: 58, borderRadius: 20, backgroundColor: color + '1A', alignItems: 'center', justifyContent: 'center', marginBottom: 6, borderWidth: 1, borderColor: color + '33' }}>
        <Ionicons name={icon} size={26} color={color} />
      </View>
      <Text style={{ color: colors.text, fontSize: 12, fontWeight: '600', textAlign: 'center' }} numberOfLines={2}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

// Landing page after login: greeting, what needs attention, quick actions, this month, recent
export default function HomeScreen({ navigation }) {
  const { profile } = useAuth();
  const { width, isTablet } = useLayout();
  const isAdmin = profile.role === 'admin';
  const isSup = profile.role === 'supervisor';
  const expenses = useExpenses(profile);
  const bankTxns = useBankTxns(profile);
  const users = useUsers(isAdmin);
  const settlements = useSettlements(profile);
  const fundTxns = useFundTxns(profile);
  const events = useEvents(profile);
  const inbox = useInbox(isAdmin);
  const reminders = useReminders(profile);
  if (!expenses) return <Loader />;

  const go = (name, params) => goTo(navigation, name, params);
  const mine = (e) => e.requestedBy === profile.id || e.raisedBy === profile.id;
  const sum = (l, f = (e) => Number(e.amount || 0)) => l.reduce((t, e) => t + f(e), 0);

  // ---------- needs attention ----------
  const att = [];
  if (isAdmin) {
    const pend = expenses.filter((e) => e.status === 'pending');
    att.push({ icon: 'document-text', color: '#F57C00', value: pend.length, label: `to approve · ${money(sum(pend))}`, go: 'Requests' });
    const bank = (bankTxns || []).filter((t) => t.status === 'pending').length;
    if (bank) att.push({ icon: 'card', color: '#2D6CDF', value: bank, label: 'bank SMS to review', go: 'Bank' });
    const settle = expenses.filter((e) => e.status === 'processed');
    if (settle.length) att.push({ icon: 'swap-horizontal', color: '#0E8C8C', value: money(sum(settle, spentAmount)), label: 'to settle with supervisors', go: 'Settlements' });
    const accounts = (users || []).filter((u) => u.status === 'pending').length;
    if (accounts) att.push({ icon: 'person-add', color: '#7B4DD6', value: accounts, label: 'new accounts to approve', go: 'Users' });
    if ((inbox || []).length) att.push({ icon: 'logo-whatsapp', color: '#25D366', value: inbox.length, label: 'WhatsApp bills to match', go: 'WhatsAppInbox' });
  } else {
    if (isSup) {
      const tasks = expenses.filter((e) => e.supervisorId === profile.id && ['approved', 'processing', 'partial'].includes(e.status));
      att.push({ icon: 'construct', color: '#7B4DD6', value: tasks.length, label: 'approved expenses to pay', go: 'Tasks' });
      const owed = expenses.filter((e) => e.supervisorId === profile.id && e.status === 'processed');
      if (owed.length) att.push({ icon: 'cash', color: '#0E8C8C', value: money(sum(owed, spentAmount)), label: 'to receive from admin', go: 'Settlements' });
      const confirm = (settlements || []).filter((s) => s.supervisorId === profile.id && s.status === 'pending');
      if (confirm.length) att.push({ icon: 'checkmark-done', color: '#1B7F5A', value: confirm.length, label: 'settlements to confirm', go: 'Settlements' });
      const f = fundSummary(profile.id, fundTxns || [], expenses);
      if (f.given > 0) att.push({ icon: 'wallet', color: '#C9A227', value: money(f.balance), label: 'advance balance', go: 'Settlements' });
    }
    const pend = expenses.filter((e) => mine(e) && e.status === 'pending');
    att.push({ icon: 'time', color: '#F57C00', value: pend.length, label: 'my requests waiting', go: isSup ? 'Tasks' : 'My Requests' });
    const info = expenses.filter((e) => mine(e) && e.status === 'info_requested').length;
    if (info) att.push({ icon: 'help-circle', color: '#E53935', value: info, label: 'need more information', go: isSup ? 'Tasks' : 'My Requests' });
  }

  const dueRem = (reminders || []).filter((r) => r.forUid === profile.id && r.status !== 'done' && r.date <= todayISO()).length;
  if (dueRem) att.unshift({ icon: 'alarm', color: '#5E35B1', value: dueRem, label: `reminder${dueRem === 1 ? '' : 's'} due`, go: 'Reminders' });

  // ---------- quick actions ----------
  const actions = [
    { icon: 'add-circle', color: colors.primary, label: isAdmin ? 'Add expense' : 'New request', go: 'NewRequest' },
    ...(isAdmin ? [{ icon: 'document-text', color: '#F57C00', label: 'Requests', go: 'Requests' }] : [{ icon: 'list', color: '#F57C00', label: isSup ? 'Tasks' : 'My requests', go: isSup ? 'Tasks' : 'My Requests' }]),
    { icon: 'calendar', color: '#7B4DD6', label: 'Events', go: 'Events' },
    { icon: 'wallet', color: '#C2185B', label: 'Money', go: 'Money' },
    { icon: 'leaf', color: '#1B7F5A', label: 'Farms', go: 'Farms' },
    ...(isAdmin ? [{ icon: 'analytics', color: '#2D6CDF', label: 'Insights', go: 'Dashboard' }] : [{ icon: 'pie-chart', color: '#2D6CDF', label: 'Reports', go: 'Reports' }]),
    ...(isAdmin || isSup ? [{ icon: 'swap-horizontal', color: '#0E8C8C', label: 'Settlements', go: 'Settlements' }] : []),
    { icon: 'alarm', color: '#5E35B1', label: 'Reminders', go: 'Reminders' },
    { icon: 'card', color: '#00897B', label: 'Bank SMS', go: 'Bank' },
  ];
  const cols = isTablet ? 8 : 4;
  const inner = Math.min(width, 1200) - 32 - (isTablet ? 56 : 0);
  const tileW = inner / cols;

  // ---------- this month ----------
  const now = new Date();
  const monthList = expenses.filter((e) => COUNTED.includes(e.status) && (isAdmin || mine(e) || e.supervisorId === profile.id)).filter((e) => {
    const d = expDate(e);
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  });
  const monthTotal = sum(monthList, spentAmount);
  const byCat = CATEGORIES.map((c) => ({ ...c, value: sum(monthList.filter((e) => e.category === c.key), spentAmount) }))
    .filter((c) => c.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 4);
  const activeEvents = (events || []).filter((e) => e.status === 'active');

  const recent = [...expenses].filter((e) => isAdmin || mine(e) || e.supervisorId === profile.id).slice(0, 3);

  return (
    <Screen>
      <Hero profile={profile} />

      <Title style={{ marginTop: 0 }}>Needs your attention</Title>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5, marginBottom: 10 }}>
        {att.map((a) => (
          <Attention key={a.label} {...a} onPress={() => go(a.go)} />
        ))}
      </View>

      <View style={{ backgroundColor: '#fff', borderRadius: 24, paddingTop: 18, paddingHorizontal: 4, marginBottom: 14, borderWidth: 1, borderColor: '#E6EEEA' }}>
        <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text, marginLeft: 14, marginBottom: 14 }}>Quick actions</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {actions.map((a) => (
            <Action key={a.label} {...a} width={tileW - 2} onPress={() => go(a.go)} />
          ))}
        </View>
      </View>

      <TouchableOpacity activeOpacity={0.85} onPress={() => go(isAdmin ? 'Dashboard' : 'Reports')} style={{ backgroundColor: '#1E2A24', borderRadius: 24, padding: 18, marginBottom: 14, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', right: -30, top: -30, width: 120, height: 120, borderRadius: 60, backgroundColor: 'rgba(255,179,0,0.16)' }} />
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: 'rgba(255,255,255,0.7)', fontWeight: '600' }}>{isAdmin ? 'Spent this month' : 'My spending this month'}</Text>
            <Text style={{ color: '#fff', fontSize: 28, fontWeight: '800', marginTop: 2 }}>{money(monthTotal)}</Text>
          </View>
          <Ionicons name="chevron-forward" size={22} color={colors.accent} />
        </View>
        {byCat.length ? (
          <View style={{ marginTop: 12 }}>
            {byCat.map((c) => (
              <View key={c.key} style={{ marginBottom: 8 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                  <Text style={{ color: '#fff', fontSize: 13 }}>{c.label}</Text>
                  <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 13 }}>{money(c.value)}</Text>
                </View>
                <View style={{ height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.12)' }}>
                  <View style={{ height: 6, borderRadius: 3, width: `${Math.max(3, (c.value / (monthTotal || 1)) * 100)}%`, backgroundColor: c.color }} />
                </View>
              </View>
            ))}
          </View>
        ) : (
          <Text style={{ color: 'rgba(255,255,255,0.6)', marginTop: 8 }}>Nothing spent yet this month.</Text>
        )}
      </TouchableOpacity>

      {activeEvents.length ? (
        <TouchableOpacity activeOpacity={0.85} onPress={() => go('Events')} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#F3E5F5', borderRadius: 20, padding: 14, marginBottom: 14 }}>
          <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: '#7B4DD6', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
            <Ionicons name="sparkles" size={20} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '800', color: '#4A148C' }}>{activeEvents.length} active event{activeEvents.length === 1 ? '' : 's'}</Text>
            <Text style={{ color: '#6A1B9A', fontSize: 13 }} numberOfLines={1}>
              {activeEvents.map((e) => e.name).join(' · ')}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color="#7B4DD6" />
        </TouchableOpacity>
      ) : null}

      {recent.length ? (
        <>
          <Title>Recent</Title>
          {recent.map((e) => (
            <ExpenseCard key={e.id} expense={e} showRequester={isAdmin} onPress={() => go('ExpenseDetail', { id: e.id })} />
          ))}
        </>
      ) : null}
    </Screen>
  );
}
