import React, { useState } from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useExpenses, useUsers } from '../../hooks';
import { Screen, Grid, Chips, Empty, Loader } from '../../components/ui';
import ExpenseCard from '../../components/ExpenseCard';
import CallButtons from '../../components/CallButtons';
import Fab from '../../components/Fab';
import { colors, CATEGORIES, STATUS } from '../../theme';
import { money, toDate, catOf, expTitle } from '../../utils/format';

const WAITING = ['pending', 'review', 'info_requested'];
const DONE_FILTERS = [
  { key: 'approved', label: 'Approved' },
  { key: 'processing', label: 'Processing' },
  { key: 'partial', label: 'Partial Paid' },
  { key: 'processed', label: 'To Settle' },
  { key: 'settled', label: 'Settled' },
  { key: 'paid', label: 'Paid' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'all', label: 'All' },
];
const CATS = [{ key: 'all', label: 'All categories' }, ...CATEGORIES];
const initials = (n) =>
  (n || '?')
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
const dayKey = (d) => (d ? `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}` : '');
function dayLabel(d) {
  if (!d) return 'EARLIER';
  const t = new Date();
  const y = new Date(Date.now() - 86400000);
  if (dayKey(d) === dayKey(t)) return 'TODAY';
  if (dayKey(d) === dayKey(y)) return 'YESTERDAY';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }).toUpperCase();
}
function ago(d) {
  if (!d) return '';
  const m = Math.round((Date.now() - d.getTime()) / 60000);
  if (m < 60) return `${Math.max(1, m)} min ago`;
  if (m < 24 * 60) return `${Math.round(m / 60)} h ago`;
  return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
}
const STAT = {
  pending: { label: 'Waiting for you', color: '#E8710A', bg: '#FFF1E3' },
  review: { label: 'Paid · review', color: '#8E44AD', bg: '#F4ECF8' },
  info_requested: { label: 'Asked for info', color: '#2D6CDF', bg: '#EAF1FD' },
};

// One request as a chat bubble from the person who raised it
function Bubble({ e, phone, uid, onOpen }) {
  const cat = catOf(e.category);
  const d = toDate(e.createdAt);
  const st = STAT[e.status];
  const who = e.status === 'review' ? e.supervisorName : e.requestedByName;
  const sub = [cat.label, e.subTypeLabel || (e.items && e.items.length ? [...new Set(e.items.map((i) => i.itemName))].slice(0, 2).join(', ') : '')].filter(Boolean).join(' · ');
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginBottom: 22 }}>
      <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: cat.color, alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
        <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>{initials(who)}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginLeft: 8, marginBottom: 5 }}>
          <Text style={{ fontSize: 11, color: '#9AA39F', flex: 1 }} numberOfLines={1}>
            <Text style={{ color: '#5B6660', fontWeight: '700' }}>{who}</Text> · {ago(d)}
          </Text>
          <CallButtons uid={uid} phone={phone} name={who} size={24} />
        </View>
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={onOpen}
          style={{ backgroundColor: '#fff', borderRadius: 18, borderBottomLeftRadius: 6, padding: 12, paddingHorizontal: 14, borderLeftWidth: 3, borderLeftColor: cat.color, shadowColor: '#0B3D2A', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2 }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={{ fontSize: 14, fontWeight: '800', color: colors.text }} numberOfLines={1}>
                {expTitle ? expTitle(e) : e.title}
              </Text>
              <Text style={{ fontSize: 11, color: colors.muted }} numberOfLines={1}>
                {sub}
              </Text>
            </View>
            <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>{money(e.status === 'review' ? e.paidAmount : e.amount)}</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: e.status === 'info_requested' ? '#EAF1FD' : colors.primary, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 6 }}>
              <Ionicons name={e.status === 'info_requested' ? 'chatbubble-ellipses' : 'checkmark'} size={13} color={e.status === 'info_requested' ? '#2D6CDF' : '#fff'} style={{ marginRight: 5 }} />
              <Text style={{ color: e.status === 'info_requested' ? '#2D6CDF' : '#fff', fontWeight: '800', fontSize: 12 }}>{e.editRequest ? 'Approve edit' : e.status === 'review' ? 'Review & settle' : e.status === 'info_requested' ? 'See reply' : 'Approve'}</Text>
            </View>
            <View style={{ flex: 1 }} />
            <View style={{ backgroundColor: st.bg, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 }}>
              <Text style={{ fontSize: 11, fontWeight: '800', color: st.color }}>{st.label}</Text>
            </View>
            {(e.bills || []).length ? <Ionicons name="image-outline" size={14} color={colors.muted} style={{ marginLeft: 8 }} /> : null}
          </View>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export default function AdminRequests({ navigation }) {
  const { profile } = useAuth();
  const expenses = useExpenses(profile);
  const users = useUsers();
  const [view, setView] = useState('waiting');
  const [status, setStatus] = useState('processed');
  const [cat, setCat] = useState('all');
  if (!expenses) return <Loader />;

  const phoneOf = (id) => ((users || []).find((u) => u.id === id) || {}).phone;
  const open = (e) => navigation.navigate('ExpenseDetail', { id: e.id });
  const waiting = expenses
    .filter((e) => WAITING.includes(e.status) || e.editRequest)
    .sort((a, b) => (toDate(b.createdAt) || 0) - (toDate(a.createdAt) || 0));
  const waitTotal = waiting.reduce((t, e) => t + Number((e.status === 'review' ? e.paidAmount : e.amount) || 0), 0);

  // group the waiting bubbles by day
  const groups = [];
  waiting.forEach((e) => {
    const lbl = dayLabel(toDate(e.createdAt));
    if (!groups.length || groups[groups.length - 1].label !== lbl) groups.push({ label: lbl, items: [] });
    groups[groups.length - 1].items.push(e);
  });

  const done = expenses.filter((e) => !WAITING.includes(e.status) && !e.editRequest && (status === 'all' || e.status === status) && (cat === 'all' || e.category === cat));

  return (
    <View style={{ flex: 1 }}>
      <Screen narrow>
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => setView(view === 'waiting' ? 'done' : 'waiting')}
          style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: view === 'waiting' ? '#FFF1E3' : '#E9F7EF', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 20 }}
        >
          <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: view === 'waiting' ? '#E8710A' : colors.primary, alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
            <Ionicons name={view === 'waiting' ? 'time' : 'checkmark-done'} size={14} color="#fff" />
          </View>
          <Text style={{ flex: 1, color: colors.text }}>
            {view === 'waiting' ? (
              <>
                <Text style={{ fontWeight: '800' }}>{waiting.length} waiting</Text> · {money(waitTotal)}
              </>
            ) : (
              <Text style={{ fontWeight: '800' }}>Done & in progress</Text>
            )}
          </Text>
          <Text style={{ fontWeight: '800', fontSize: 12, color: view === 'waiting' ? '#E8710A' : colors.primary }}>{view === 'waiting' ? 'See done ›' : '‹ Waiting'}</Text>
        </TouchableOpacity>

        {view === 'waiting' ? (
          waiting.length === 0 ? (
            <Empty icon="checkmark-done-outline" text="All caught up. Nothing waiting for you." />
          ) : (
            groups.map((g) => (
              <View key={g.label}>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 16 }}>
                  <View style={{ flex: 1, height: 1, backgroundColor: '#E3E8E5' }} />
                  <Text style={{ fontSize: 11, fontWeight: '800', color: '#9AA39F', marginHorizontal: 10, letterSpacing: 0.6 }}>{g.label}</Text>
                  <View style={{ flex: 1, height: 1, backgroundColor: '#E3E8E5' }} />
                </View>
                {g.items.map((e) => (
                  <Bubble key={e.id} e={e} phone={phoneOf(e.status === 'review' ? e.supervisorId : e.requestedBy)} uid={e.status === 'review' ? e.supervisorId : e.requestedBy} onOpen={() => open(e)} />
                ))}
              </View>
            ))
          )
        ) : (
          <>
            <Chips options={DONE_FILTERS} value={status} onChange={setStatus} />
            <Chips options={CATS} value={cat} onChange={setCat} />
            {done.length === 0 ? (
              <Empty text="No requests here." />
            ) : (
              <Grid items={done} keyExtractor={(e) => e.id} renderItem={(e) => <ExpenseCard expense={e} showRequester showSupervisor onPress={() => open(e)} />} />
            )}
          </>
        )}
        <View style={{ height: 90 }} />
      </Screen>
      <Fab label="Personal expense" icon="person-add" onPress={() => navigation.navigate('NewRequest')} />
    </View>
  );
}
