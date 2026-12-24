import React from 'react';
import { View, TouchableOpacity, ScrollView } from 'react-native';
import { Text } from '../../i18n/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useExpenses, useBankTxns, useUsers, useEvents, useInbox, useReminders, useMoneyEntries, useReceivedFunds, useAdminContact } from '../../hooks';
import { publishAdminContact } from '../../services/db';
import { publishDirectory } from '../../services/plan';
import CallButtons from '../../components/CallButtons';
import { todayISO } from '../../utils/format';
import { Screen, Loader, useLayout } from '../../components/ui';
import { openAssistant } from '../../services/voice';
import { colors } from '../../theme';
import { money, moneyShort, spentAmount, expDate } from '../../utils/format';
import { goTo } from '../../navigation/navRef';
import { canInvest, canLoans } from '../../utils/access';
import SimpleHome from '../user/SimpleHome';

const COUNTED = ['approved', 'processing', 'partial', 'review', 'processed', 'settled', 'paid'];
const ROLE = { admin: 'Admin', supervisor: 'Supervisor', user: 'Member' };

function greetingEn() {
  const h = new Date().getHours();
  return h >= 4 && h < 12 ? 'Good morning' : h >= 12 && h < 17 ? 'Good afternoon' : 'Good evening';
}

const initialsOf = (name) =>
  (name || '?')
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

// Green block: photo (opens profile), greeting, role, voice
function Hero({ profile, onProfile }) {
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <View style={{ backgroundColor: colors.primary, borderRadius: 24, padding: 20, marginBottom: 24, overflow: 'hidden', shadowColor: colors.primary, shadowOpacity: 0.25, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 6 }}>
      <View style={{ position: 'absolute', right: -50, top: -60, width: 180, height: 180, borderRadius: 90, backgroundColor: 'rgba(255,255,255,0.07)' }} />
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <TouchableOpacity
          onPress={onProfile}
          accessibilityLabel="Open my profile"
          activeOpacity={0.8}
          style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: 'rgba(255,255,255,0.18)', borderWidth: 2, borderColor: 'rgba(255,255,255,0.45)', alignItems: 'center', justifyContent: 'center', marginRight: 14 }}
        >
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 18 }}>{initialsOf(profile.name)}</Text>
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={{ color: '#D6F0E4', fontSize: 13 }}>{today}</Text>
          <Text style={{ color: '#fff', fontSize: 22, fontWeight: '800', marginTop: 2 }} numberOfLines={2}>
            {greetingEn()}, {(profile.name || '').split(' ')[0]}
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 16 }}>
        <TouchableOpacity onPress={onProfile} activeOpacity={0.8} style={{ backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6 }}>
          <Text style={{ color: '#fff', fontWeight: '600', fontSize: 12 }}>{ROLE[profile.role] || profile.role} · tap photo for profile</Text>
        </TouchableOpacity>
        <View style={{ flex: 1 }} />
        <TouchableOpacity onPress={openAssistant} activeOpacity={0.85} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8 }}>
          <Ionicons name="mic" size={16} color={colors.primary} style={{ marginRight: 6 }} />
          <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 14 }}>Voice</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// Small sliding figure card (Spent, Earned, Shares, Gold)
function Stat({ icon, color, bg, ink, label, value, sub, onPress }) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} style={{ width: 118, backgroundColor: bg, borderRadius: 18, padding: 12, marginRight: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
        <View style={{ width: 24, height: 24, borderRadius: 8, backgroundColor: color, alignItems: 'center', justifyContent: 'center', marginRight: 7 }}>
          <Ionicons name={icon} size={13} color="#fff" />
        </View>
        <Text style={{ color: ink, fontWeight: '700', fontSize: 12 }}>{label}</Text>
      </View>
      <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={{ color: ink, fontWeight: '600', fontSize: 10, marginTop: 2 }} numberOfLines={1}>
        {sub}
      </Text>
    </TouchableOpacity>
  );
}

function Action({ icon, color, label, badge, onPress, width }) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.8} style={{ width, alignItems: 'center', marginBottom: 22 }}>
      <View style={{ width: 60, height: 60, borderRadius: 20, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', marginBottom: 8, shadowColor: '#0B3D2A', shadowOpacity: 0.09, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 3 }}>
        <Ionicons name={icon} size={26} color={color} />
        {badge ? (
          <View style={{ position: 'absolute', top: -5, right: -5, minWidth: 21, height: 21, paddingHorizontal: 5, borderRadius: 11, backgroundColor: colors.danger, borderWidth: 2, borderColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>{badge > 99 ? '99+' : badge}</Text>
          </View>
        ) : null}
      </View>
      <Text style={{ color: '#3A4440', fontSize: 12, fontWeight: '600', textAlign: 'center' }} numberOfLines={1}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

// gold paid per currency (India ₹ / UAE AED kept apart)
const goldPaid = (gold) => {
  const by = (c) => gold.filter((e) => (e.currency || 'INR') === c).reduce((t, e) => t + Number(e.amount || 0), 0);
  const aed = by('AED');
  return `${moneyShort(by('INR'))}${aed ? ` · AED ${Math.round(aed).toLocaleString('en-US')}` : ''} paid`;
};
const pct = (now, before) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);
const sign = (n) => (n == null ? '' : `${n >= 0 ? '+' : ''}${n}% vs last month`);
const ym = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

// Landing page: green greeting, this month's figures (swipe), quick actions. No bottom bar.
// Users get the simple voice-first home; supervisors and admin the full one
export default function HomeScreen(props) {
  const { profile } = useAuth();
  return profile && profile.role === 'user' ? <SimpleHome {...props} /> : <FullHome {...props} />;
}

function FullHome({ navigation }) {
  const { profile } = useAuth();
  const insets = useSafeAreaInsets();
  const { width, isTablet } = useLayout();
  const isAdmin = profile.role === 'admin';
  const isSup = profile.role === 'supervisor';
  const canShare = canInvest(profile);
  const expenses = useExpenses(profile);
  const bankTxns = useBankTxns(profile);
  const users = useUsers(isAdmin);
  const events = useEvents(profile);
  const inbox = useInbox(isAdmin);
  const reminders = useReminders(profile);
  const gold = useMoneyEntries(profile, canShare ? 'gold' : null) || [];
  const share = useMoneyEntries(profile, canShare ? 'share' : null) || [];
  const pocket = useMoneyEntries(profile, isAdmin ? null : 'personal') || [];
  const received = useReceivedFunds(isAdmin ? profile : null) || [];
  const adminContact = useAdminContact(!isAdmin);
  // keep the admin's phone available to everyone for calls
  React.useEffect(() => {
    if (isAdmin) publishAdminContact(profile).catch(() => {});
  }, [isAdmin, profile.name, profile.phone]);
  // names of approved users, so anyone can add app users to a trip
  const dirKey = (users || []).filter((u) => u.status === 'approved').map((u) => u.id + u.name).join('|');
  React.useEffect(() => {
    if (isAdmin && users && users.length) publishDirectory(users).catch(() => {});
  }, [isAdmin, dirKey]);
  if (!expenses) return <Loader />;

  const go = (name, params) => goTo(navigation, name, params);
  const mine = (e) => e.requestedBy === profile.id || e.raisedBy === profile.id;
  const sum = (l, f = (e) => Number(e.amount || 0)) => l.reduce((t, e) => t + f(e), 0);

  // ---------- this month ----------
  const now = new Date();
  const thisM = ym(now);
  const lastM = ym(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const counted = expenses.filter((e) => COUNTED.includes(e.status) && (isAdmin || mine(e) || e.supervisorId === profile.id));
  const inMonth = (m) => counted.filter((e) => ym(expDate(e)) === m);
  const spent = sum(inMonth(thisM), spentAmount);
  const spentBefore = sum(inMonth(lastM), spentAmount);
  const monthCount = inMonth(thisM).length;

  const stats = [
    { key: 'spent', icon: 'stats-chart', color: '#E5533D', bg: '#FFF1EE', ink: '#A8321F', label: 'Spent', value: money(spent), sub: sign(pct(spent, spentBefore)) || `${monthCount} expense${monthCount === 1 ? '' : 's'}`, go: () => go(isAdmin ? 'Dashboard' : 'Reports') },
  ];
  if (isAdmin) {
    const recIn = (m) => sum(received.filter((r) => !(r.fundType === 'loan' || r.source === 'loan') && (r.date || '').startsWith(m)));
    const earned = recIn(thisM);
    stats.push({ key: 'earned', icon: 'wallet', color: '#1B7F5A', bg: '#E9F7EF', ink: '#14603F', label: 'Income', value: money(earned), sub: sign(pct(earned, recIn(lastM))) || 'this month', go: () => go('MoneySection', { section: 'received' }) });
  } else if (isSup) {
    const owed = sum(expenses.filter((e) => e.supervisorId === profile.id && e.status === 'processed'), spentAmount);
    stats.push({ key: 'owed', icon: 'cash', color: '#1B7F5A', bg: '#E9F7EF', ink: '#14603F', label: 'To receive', value: money(owed), sub: 'from admin', go: () => go('Settlements') });
  } else {
    const p = sum(pocket.filter((e) => (e.date || '').startsWith(thisM)));
    stats.push({ key: 'pocket', icon: 'person', color: '#AB47BC', bg: '#F6ECF8', ink: '#7B1FA2', label: 'Pocket money', value: money(p), sub: 'this month', go: () => go('MoneySection', { section: 'personal' }) });
  }
  if (canShare) {
    const net = sum(share.filter((e) => e.direction === 'out')) - sum(share.filter((e) => e.direction === 'in'));
    const names = new Set(share.map((e) => e.shareName || e.symbol).filter(Boolean)).size;
    stats.push({ key: 'shares', icon: 'trending-up', color: '#5E35B1', bg: '#F2EEFC', ink: '#4527A0', label: 'Shares', value: money(net), sub: names ? `${names} share${names === 1 ? '' : 's'} · invested` : 'net invested', go: () => go('MoneySection', { section: 'share' }) });
  }
  const grams = Math.round(gold.reduce((t, e) => t + Number(e.grams || 0), 0) * 1000) / 1000;
  if (canShare) stats.push({ key: 'gold', icon: 'diamond', color: '#A8841A', bg: '#FDF6E3', ink: '#7A5E0C', label: 'Gold', value: `${grams} g`, sub: goldPaid(gold), go: () => go('MoneySection', { section: 'gold' }) });

  // ---------- badges ----------
  const dueRem = (reminders || []).filter((r) => r.forUid === profile.id && r.status !== 'done' && r.date <= todayISO()).length;
  const pending = expenses.filter((e) => e.status === 'pending' || e.status === 'review').length;
  const toSettle = expenses.filter((e) => e.status === 'processed').length;
  const bankPending = (bankTxns || []).filter((t) => t.status === 'pending').length;
  const newUsers = (users || []).filter((u) => u.status === 'pending').length;
  const supTasks = expenses.filter((e) => e.supervisorId === profile.id && ['approved', 'processing', 'partial'].includes(e.status)).length;
  const myInfo = expenses.filter((e) => mine(e) && e.status === 'info_requested').length;
  const supOwed = expenses.filter((e) => e.supervisorId === profile.id && e.status === 'processed').length;
  const activeEvents = (events || []).filter((e) => e.status === 'active').length;

  // ---------- quick actions (8, the last is More) ----------
  const actions = [
    { icon: 'add', color: colors.primary, label: 'New expense', go: 'NewRequest' },
    isAdmin
      ? { icon: 'list', color: '#E8710A', label: 'Requests', go: 'Requests', badge: pending }
      : isSup
      ? { icon: 'construct-outline', color: '#E8710A', label: 'Tasks', go: 'Tasks', badge: supTasks }
      : { icon: 'list', color: '#E8710A', label: 'My requests', go: 'My Requests', badge: myInfo },
    { icon: 'calendar-outline', color: '#7B4DD6', label: 'Events', go: 'Events', badge: 0, dot: activeEvents },
    { icon: 'wallet-outline', color: '#C2185B', label: 'Money', go: 'Money' },
    canShare && { icon: 'trending-up', color: '#5E35B1', label: 'Investments', go: 'Investments' },
    { icon: 'leaf-outline', color: '#2E7D32', label: 'Farms', go: 'Farms' },
    { icon: 'airplane-outline', color: '#0E7C9C', label: 'Trips', go: 'Trips' },
    canLoans(profile) && { icon: 'business-outline', color: '#3C4A43', label: 'Loans', go: 'BankLoans' },
    { icon: 'alarm-outline', color: '#5E35B1', label: 'Reminders', go: 'Reminders', badge: dueRem },
    isAdmin
      ? { icon: 'swap-horizontal', color: '#0E7C7B', label: 'Settlements', go: 'Settlements', badge: toSettle }
      : isSup
      ? { icon: 'swap-horizontal', color: '#0E7C7B', label: 'Settlements', go: 'Settlements', badge: supOwed }
      : { icon: 'pie-chart-outline', color: '#2D6CDF', label: 'Reports', go: 'Reports' },
    { icon: 'card-outline', color: '#00897B', label: 'Bank SMS', go: 'Bank', badge: bankPending },
    { icon: 'grid-outline', color: '#3C4A43', label: 'More', go: 'More', badge: isAdmin ? newUsers + (inbox || []).length : 0 },
  ].filter(Boolean);
  const cols = isTablet ? 8 : 4;
  const inner = Math.min(width, 1200) - 40 - (isTablet ? 56 : 0);
  const tileW = inner / cols;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top }}>
      <Screen>
        <View style={{ paddingTop: 8, paddingHorizontal: 4 }}>
          <Hero profile={profile} onProfile={() => go('Profile')} />
          {isSup ? (
            <TouchableOpacity activeOpacity={0.85} onPress={() => go('SimpleExpense')} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 20, padding: 12, marginTop: -8, marginBottom: 16, elevation: 2 }}>
              <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
                <Ionicons name="mic" size={24} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', color: colors.text, fontSize: 15 }}>Speak your expense</Text>
                <Text style={{ fontSize: 12, color: colors.muted }}>Farm, home, event or personal — by voice or pictures</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </TouchableOpacity>
          ) : null}

          {!isAdmin && adminContact ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 20, padding: 12, marginTop: -8, marginBottom: 22, shadowColor: '#0B3D2A', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2 }}>
              <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
                <Text style={{ color: '#fff', fontWeight: '800' }}>{initialsOf(adminContact.name)}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', color: colors.text }}>{adminContact.name} · Admin</Text>
                <Text style={{ fontSize: 12, color: colors.muted }}>Call or video call in the app</Text>
              </View>
              <CallButtons uid={adminContact.uid} phone={adminContact.phone} name={adminContact.name} />
            </View>
          ) : null}

          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 12 }}>
            <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>This month</Text>
            {stats.length > 3 ? <Text style={{ fontSize: 12, color: colors.muted }}>Swipe for more</Text> : null}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20 }}>
            {stats.map((x) => (
              <Stat key={x.key} {...x} onPress={x.go} />
            ))}
          </ScrollView>

          <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text, marginTop: 28, marginBottom: 16 }}>Quick actions</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {actions.map((a) => (
              <Action key={a.label} {...a} width={tileW} onPress={() => go(a.go)} />
            ))}
          </View>
        </View>
      </Screen>
    </View>
  );
}
