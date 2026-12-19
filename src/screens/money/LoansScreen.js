import React, { useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useLoans, useMoneyEntries, useReceivedFunds } from '../../hooks';
import { useLayout } from '../../components/ui';
import { Screen, Grid, Card, Chips, Button, Title, Input, Empty, Loader, styles as ui } from '../../components/ui';
import MoneyBook from './MoneyBook';
import PersonalExpense from './PersonalExpense';
import ReceivedFunds from './ReceivedFunds';
import GoldBook from './GoldBook';
import PdfButton from '../../components/PdfButton';
import { loansDoc } from '../../utils/moneyPdf';
import { BOOKS } from '../../utils/moneyBooks';
import LoanCard from '../../components/LoanCard';
import { colors, LOAN_COLORS } from '../../theme';
import { money, todayISO } from '../../utils/format';
import { computeLoan } from '../../utils/loan';

const SECTIONS = [
  { key: 'lent', group: 'money', label: 'Money Lent', icon: 'arrow-up-circle', color: LOAN_COLORS.lent, sub: 'Money you gave, to be received back' },
  { key: 'borrowed', group: 'money', label: 'Money Borrowed', icon: 'arrow-down-circle', color: LOAN_COLORS.borrowed, sub: 'Loans taken, EMIs, repayments' },
  { key: 'personal', group: 'money', label: 'Pocket Money', icon: 'wallet', color: '#C2185B', sub: 'Money given to family & people', adminSub: 'Money given to you' },
  { key: 'received', group: 'money', label: 'Income', icon: 'cash', color: '#00897B', sub: 'Money that came in: repayments, crop sales, rent', adminOnly: true },
  { key: 'share', group: 'invest', label: BOOKS.share.title, icon: 'trending-up', color: BOOKS.share.color, sub: 'Shares, holders & live prices', roles: ['admin', 'supervisor'] },
  { key: 'gold', group: 'invest', label: 'Gold', icon: 'diamond', color: '#C9A227', sub: 'Gold in ₹ and AED: grams, purity, ornaments' },
];
export const sectionLabel = (k) => (SECTIONS.find((x) => x.key === k) || {}).label || 'Money';

// Money / Investments landing: tiles; each opens on its own page (Back returns here)
export default function LoansScreen({ navigation, route, group = 'money' }) {
  const { profile } = useAuth();
  const isAdmin = profile.role === 'admin';
  const sections = SECTIONS.filter((x) => x.group === group && (!x.adminOnly || isAdmin) && (!x.roles || x.roles.includes(profile.role))).map((x) =>
    x.adminSub && !isAdmin ? { ...x, sub: x.adminSub } : x
  );
  // a link straight to one section (e.g. from Home)
  React.useEffect(() => {
    if (route?.params?.section) navigation.navigate('MoneySection', { section: route.params.section });
  }, [route?.params?.section]);
  return <MoneyHome profile={profile} sections={sections} onPick={(k) => navigation.navigate('MoneySection', { section: k })} />;
}

export function InvestmentsScreen(props) {
  return <LoansScreen {...props} group="invest" />;
}

// One money / investment section on its own page
export function MoneySection({ navigation, route }) {
  const { profile } = useAuth();
  const section = route.params.section;
  React.useEffect(() => navigation.setOptions({ title: sectionLabel(section) }), [section]);
  return (
    <Screen>
      {section === 'lent' || section === 'borrowed' ? (
        <LendBorrow key={section} type={section} navigation={navigation} profile={profile} />
      ) : section === 'gold' ? (
        <GoldBook profile={profile} />
      ) : section === 'personal' ? (
        <PersonalExpense profile={profile} />
      ) : section === 'received' ? (
        <ReceivedFunds profile={profile} />
      ) : (
        <MoneyBook key={section} book={section} profile={profile} />
      )}
    </Screen>
  );
}

const TYPE_FILTERS_ONE = [
  { key: 'active', label: 'Active' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'closed', label: 'Closed' },
  { key: 'all', label: 'All' },
];

// Money lent OR money borrowed (each has its own section)
function LendBorrow({ type, navigation, profile }) {
  const loans = useLoans(profile);
  const isAdmin = profile.role === 'admin';
  const [filter, setFilter] = useState('active');
  const [who, setWho] = useState('all');
  const [q, setQ] = useState('');
  if (!loans) return <Loader />;

  const lent = type === 'lent';
  const color = LOAN_COLORS[type];
  const mine = loans.filter((l) => l.type === type);
  const withCalc = mine.map((l) => ({ ...l, calc: computeLoan(l) }));
  const scoped = withCalc.filter((l) => who === 'all' || l.createdBy === who);
  const active = scoped.filter((l) => l.status === 'active');
  const outstanding = active.reduce((s, l) => s + l.calc.outstanding, 0);
  const principalLeft = active.reduce((s, l) => s + l.calc.principalOutstanding, 0);
  const interestDue = active.reduce((s, l) => s + (l.calc.interestOutstanding || 0), 0);
  const overdueCount = active.filter((l) => l.calc.overdue).length;

  const list = scoped
    .filter((l) => {
      if (filter === 'closed') return l.status === 'closed';
      if (filter === 'active') return l.status === 'active';
      if (filter === 'overdue') return l.status === 'active' && l.calc.overdue;
      return true;
    })
    .filter((l) => !q || (l.partyName + ' ' + (l.notes || '')).toLowerCase().includes(q.toLowerCase()));

  const creators = [...new Map(mine.map((l) => [l.createdBy, l.createdByName])).entries()];

  return (
    <View>
      <View style={{ backgroundColor: color, borderRadius: 22, padding: 18, marginBottom: 14, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', right: -30, top: -30, width: 140, height: 140, borderRadius: 70, backgroundColor: 'rgba(255,255,255,0.10)' }} />
        <View style={{ position: 'absolute', right: 40, bottom: -50, width: 100, height: 100, borderRadius: 50, backgroundColor: 'rgba(255,255,255,0.07)' }} />
        <Text style={{ color: 'rgba(255,255,255,0.85)', fontWeight: '600' }}>{lent ? 'To receive back' : 'To pay back'}</Text>
        <Text style={{ color: '#fff', fontSize: 30, fontWeight: '800', marginTop: 2 }}>{money(outstanding)}</Text>
        <View style={[ui.row, { marginTop: 12 }]}>
          {[
            ['Principal', money(principalLeft)],
            ['Interest due', money(interestDue)],
            ['Active', `${active.length}${overdueCount ? ` · ${overdueCount} overdue` : ''}`],
          ].map(([k, v]) => (
            <View key={k} style={{ flex: 1 }}>
              <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 12 }}>{k}</Text>
              <Text style={{ color: '#fff', fontWeight: '700' }}>{v}</Text>
            </View>
          ))}
        </View>
      </View>

      <Button title={lent ? 'Record Money Lent' : 'Record Money Borrowed'} icon="add" onPress={() => navigation.navigate('LoanForm', { type })} style={{ marginBottom: 10 }} />
      <PdfButton build={() => loansDoc(scoped, type)} preparedBy={profile.name} />

      {isAdmin && creators.length > 1 ? (
        <Chips
          options={[{ key: 'all', label: 'Everyone' }, ...creators.map(([id, name]) => ({ key: id, label: name, icon: 'person-outline' }))]}
          value={who}
          onChange={setWho}
        />
      ) : null}

      <Title>{lent ? 'Money lent' : 'Money borrowed'}</Title>
      <Chips options={TYPE_FILTERS_ONE} value={filter} onChange={setFilter} />
      <Input placeholder="Search by name or note" value={q} onChangeText={setQ} />
      {list.length === 0 ? (
        <Empty icon={lent ? 'arrow-up-circle-outline' : 'arrow-down-circle-outline'} text={mine.length ? 'No records match.' : lent ? 'No money lent yet.' : 'No money borrowed yet.'} />
      ) : (
        <Grid items={list} keyExtractor={(l) => l.id} renderItem={(l) => <LoanCard loan={l} showBy={isAdmin || l.createdBy !== profile.id} onPress={() => navigation.navigate('LoanDetail', { id: l.id })} />} />
      )}
    </View>
  );
}

const gramsOf = (l) => Math.round(l.reduce((t, e) => t + Number(e.grams || 0), 0) * 1000) / 1000;
const sumAmt = (l, dir) => l.filter((e) => !dir || e.direction === dir).reduce((t, e) => t + Number(e.amount || 0), 0);

// Money landing page: the big picture first, then a colourful tile per section
function MoneyHome({ profile, sections, onPick }) {
  const { width, isTablet } = useLayout();
  const isAdmin = profile.role === 'admin';
  const canShare = ['admin', 'supervisor'].includes(profile.role);
  const loans = useLoans(profile) || [];
  const gold = useMoneyEntries(profile, 'gold') || [];
  const share = useMoneyEntries(profile, canShare ? 'share' : null) || [];
  const pocket = useMoneyEntries(profile, 'personal') || [];
  const received = useReceivedFunds(isAdmin ? profile : null) || [];

  const active = loans.filter((l) => l.status === 'active').map((l) => ({ ...l, c: computeLoan(l) }));
  const toReceive = active.filter((l) => l.type === 'lent').reduce((t, l) => t + l.c.outstanding, 0);
  const toPay = active.filter((l) => l.type === 'borrowed').reduce((t, l) => t + l.c.outstanding, 0);
  const month = todayISO().slice(0, 7);
  const figure = {
    lent: [money(toReceive), `${active.filter((l) => l.type === 'lent').length} active`],
    borrowed: [money(toPay), `${active.filter((l) => l.type === 'borrowed').length} active`],
    share: [money(sumAmt(share, 'out') - sumAmt(share, 'in')), 'net invested'],
    gold: [`${gramsOf(gold)} g`, (() => { const a = sumAmt(gold.filter((e) => e.currency === 'AED')); return money(sumAmt(gold.filter((e) => (e.currency || 'INR') === 'INR'))) + (a ? ` · AED ${Math.round(a).toLocaleString('en-US')}` : ''); })()],
    personal: [money(sumAmt(pocket.filter((e) => (e.date || '').startsWith(month)))), 'this month'],
    received: [money(sumAmt(received)), `${received.length} entries`],
    bank: ['SMS', 'debits → expenses'],
  };
  const cols = isTablet ? 3 : 2;
  const tileW = (Math.min(width, 1200) - 32 - (isTablet ? 56 : 0) - (cols - 1) * 10) / cols;
  const net = toReceive - toPay;

  return (
    <Screen>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
        {sections.map((x) => {
          const [big, small] = figure[x.key] || ['', ''];
          return (
            <TouchableOpacity
              key={x.key}
              onPress={() => onPick(x.key)}
              activeOpacity={0.85}
              style={{ width: tileW, backgroundColor: x.color + '14', borderRadius: 20, padding: 16, marginBottom: 10, minHeight: 128, overflow: 'hidden' }}
            >
              <View style={{ position: 'absolute', right: -22, top: -22, width: 76, height: 76, borderRadius: 38, backgroundColor: x.color + '12' }} />
              <View style={{ width: 38, height: 38, borderRadius: 13, backgroundColor: x.color, alignItems: 'center', justifyContent: 'center', marginBottom: 10, shadowColor: x.color, shadowOpacity: 0.35, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 3 }}>
                <Ionicons name={x.icon} size={20} color="#fff" />
              </View>
              <Text style={{ color: x.color, fontWeight: '700', fontSize: 14 }} numberOfLines={1}>
                {x.label}
              </Text>
              <Text style={{ color: colors.text, fontWeight: '800', fontSize: 18, marginTop: 4 }} numberOfLines={1} adjustsFontSizeToFit>
                {big}
              </Text>
              <Text style={{ color: colors.muted, fontSize: 12 }} numberOfLines={1}>
                {small}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </Screen>
  );
}
