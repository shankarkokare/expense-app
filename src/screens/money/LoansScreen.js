import React, { useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useLoans } from '../../hooks';
import { Screen, Grid, Card, Chips, Button, Title, Input, Empty, Loader, styles as ui } from '../../components/ui';
import MoneyBook from './MoneyBook';
import PersonalExpense from './PersonalExpense';
import ReceivedFunds from './ReceivedFunds';
import GoldBook from './GoldBook';
import { BOOKS } from '../../utils/moneyBooks';
import LoanCard from '../../components/LoanCard';
import { colors, LOAN_COLORS } from '../../theme';
import { money } from '../../utils/format';
import { computeLoan } from '../../utils/loan';

const SECTIONS = [
  { key: 'lent', label: 'Money Lent', icon: 'arrow-up-circle', color: LOAN_COLORS.lent, sub: 'Money you gave, to be received back' },
  { key: 'borrowed', label: 'Money Borrowed', icon: 'arrow-down-circle', color: LOAN_COLORS.borrowed, sub: 'Loans taken, EMIs, repayments' },
  { key: 'share', label: BOOKS.share.title, icon: 'trending-up', color: BOOKS.share.color, sub: 'Investments by account holder' },
  { key: 'gold', label: 'Gold', icon: 'diamond', color: '#C9A227', sub: 'Gold purchases: 24K / 22K, grams, ornaments' },
  { key: 'personal', label: 'Pocket Money', icon: 'wallet', color: '#C2185B', sub: 'Money given to family & people', adminSub: 'Money given to you' },
  { key: 'received', label: 'Received Funds', icon: 'cash', color: '#00897B', sub: 'Money received, tallied with payments', adminOnly: true },
  { key: 'bank', label: 'Bank SMS', icon: 'card', color: '#2D6CDF', sub: 'Bank debit messages → expenses' },
];

// "Money" tab: choose what to see; nothing is loaded until a section is picked
export default function LoansScreen({ navigation }) {
  const { profile } = useAuth();
  const [section, setSection] = useState(null);

  const isAdmin = profile.role === 'admin';
  const sections = SECTIONS.filter((x) => !x.adminOnly || isAdmin).map((x) => (x.adminSub && !isAdmin ? { ...x, sub: x.adminSub } : x));
  const pick = (k) => (k === 'bank' ? navigation.navigate('Bank') : setSection(k));

  if (!section) {
    return (
      <Screen>
        <Text style={{ color: colors.muted, marginBottom: 12 }}>Which money records do you want to see?</Text>
        <Grid
          items={sections}
          keyExtractor={(x) => x.key}
          renderItem={(x) => (
            <Card onPress={() => pick(x.key)} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: x.color + '0D', borderColor: x.color + '33', overflow: 'hidden' }}>
              <View style={{ position: 'absolute', right: -18, bottom: -26, width: 80, height: 80, borderRadius: 40, backgroundColor: x.color + '14' }} />
              <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: x.color, alignItems: 'center', justifyContent: 'center', marginRight: 14 }}>
                <Ionicons name={x.icon} size={24} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', fontSize: 16, color: colors.text }}>{x.label}</Text>
                <Text style={{ color: colors.muted, fontSize: 13, marginTop: 2 }}>{x.sub}</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={x.color} />
            </Card>
          )}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <Chips
        options={sections.filter((x) => x.key !== 'bank').map((x) => ({ key: x.key, label: x.label, icon: x.icon }))}
        value={section}
        onChange={setSection}
      />
      <TouchableOpacity onPress={() => setSection(null)} style={[ui.row, { marginBottom: 10 }]} hitSlop={8}>
        <Ionicons name="grid-outline" size={14} color={colors.primary} style={{ marginRight: 4 }} />
        <Text style={{ color: colors.primary, fontSize: 13 }}>All money sections</Text>
      </TouchableOpacity>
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

      <Button title={lent ? 'Record Money Lent' : 'Record Money Borrowed'} icon="add" onPress={() => navigation.navigate('LoanForm', { type })} style={{ marginBottom: 14 }} />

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
