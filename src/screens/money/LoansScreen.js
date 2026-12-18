import React, { useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useLoans } from '../../hooks';
import { Screen, Grid, Card, Chips, Button, Title, Input, Empty, Loader, styles as ui } from '../../components/ui';
import MoneyBook from './MoneyBook';
import PersonalExpense from './PersonalExpense';
import ReceivedFunds from './ReceivedFunds';
import { BOOKS } from '../../utils/moneyBooks';
import LoanCard from '../../components/LoanCard';
import { colors, LOAN_COLORS } from '../../theme';
import { money } from '../../utils/format';
import { computeLoan } from '../../utils/loan';

const TYPE_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'lent', label: 'Lent' },
  { key: 'borrowed', label: 'Borrowed' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'closed', label: 'Closed' },
];

function SummaryCard({ label, value, color, icon, sub }) {
  return (
    <Card style={{ borderLeftWidth: 4, borderLeftColor: color }}>
      <View style={ui.row}>
        <Ionicons name={icon} size={16} color={color} style={{ marginRight: 6 }} />
        <Text style={{ color: colors.muted, fontWeight: '600', fontSize: 13 }}>{label}</Text>
      </View>
      <Text style={{ fontSize: 17, fontWeight: '700', color, marginTop: 4 }}>{money(value)}</Text>
      {sub ? <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>{sub}</Text> : null}
    </Card>
  );
}

const SECTIONS = [
  { key: 'loans', label: 'Lend & Borrow', icon: 'swap-vertical-outline', color: LOAN_COLORS.lent, sub: 'Money lent or borrowed, EMIs' },
  { key: 'share', label: BOOKS.share.title, icon: BOOKS.share.icon, color: BOOKS.share.color, sub: 'Money given to share market' },
  { key: 'personal', label: 'Personal Expense', icon: 'wallet-outline', color: '#C2185B', sub: 'Money given to family & people', adminSub: 'Money given to you' },
  { key: 'received', label: 'Received Funds', icon: 'arrow-down-circle-outline', color: '#00897B', sub: 'Money received, tallied with payments', adminOnly: true },
  { key: 'bank', label: 'Bank SMS', icon: 'card-outline', color: '#00897B', sub: 'Bank debit messages → expenses' },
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
            <Card onPress={() => pick(x.key)} style={{ flexDirection: 'row', alignItems: 'center', borderLeftWidth: 4, borderLeftColor: x.color }}>
              <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: x.color + '1A', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
                <Ionicons name={x.icon} size={22} color={x.color} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', fontSize: 16, color: colors.text }}>{x.label}</Text>
                <Text style={{ color: colors.muted, fontSize: 13 }}>{x.sub}</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.muted} />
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
      {section === 'loans' ? (
        <LendBorrow navigation={navigation} profile={profile} />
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

function LendBorrow({ navigation, profile }) {
  const loans = useLoans(profile);
  const isAdmin = profile.role === 'admin';
  const [filter, setFilter] = useState('all');
  const [who, setWho] = useState('all');
  const [q, setQ] = useState('');
  if (!loans) return <Loader />;

  const withCalc = loans.map((l) => ({ ...l, calc: computeLoan(l) }));
  const scoped = withCalc.filter((l) => who === 'all' || l.createdBy === who);
  const active = scoped.filter((l) => l.status === 'active');
  const receive = active.filter((l) => l.type === 'lent').reduce((s, l) => s + l.calc.outstanding, 0);
  const owe = active.filter((l) => l.type === 'borrowed').reduce((s, l) => s + l.calc.outstanding, 0);
  const overdueCount = active.filter((l) => l.calc.overdue).length;

  const list = scoped
    .filter((l) => {
      if (filter === 'closed') return l.status === 'closed';
      if (l.status === 'closed' && filter !== 'all') return false;
      if (filter === 'overdue') return l.calc.overdue;
      return filter === 'all' || l.type === filter;
    })
    .filter((l) => !q || (l.partyName + ' ' + (l.notes || '')).toLowerCase().includes(q.toLowerCase()));

  const creators = [...new Map(loans.map((l) => [l.createdBy, l.createdByName])).entries()];

  return (
    <View>
      <Button title="New Lend / Borrow Entry" icon="add" onPress={() => navigation.navigate('LoanForm')} style={{ marginBottom: 14 }} />

      {isAdmin && creators.length > 1 ? (
        <Chips
          options={[{ key: 'all', label: 'Everyone' }, ...creators.map(([id, name]) => ({ key: id, label: name, icon: 'person-outline' }))]}
          value={who}
          onChange={setWho}
        />
      ) : null}

      <Grid
        items={[
          { label: 'To receive (lent)', value: receive, color: LOAN_COLORS.lent, icon: 'arrow-up-circle-outline', sub: `${active.filter((l) => l.type === 'lent').length} active` },
          { label: 'To pay (borrowed)', value: owe, color: LOAN_COLORS.borrowed, icon: 'arrow-down-circle-outline', sub: `${active.filter((l) => l.type === 'borrowed').length} active${overdueCount ? ` · ${overdueCount} overdue` : ''}` },
        ]}
        keyExtractor={(s) => s.label}
        renderItem={(s) => <SummaryCard {...s} />}
      />


      <Title>Lend & borrow records</Title>
      <Chips options={TYPE_FILTERS} value={filter} onChange={setFilter} />
      <Input placeholder="Search by name or note" value={q} onChangeText={setQ} />
      {list.length === 0 ? (
        <Empty icon="swap-vertical-outline" text={loans.length ? 'No records match.' : 'No entries yet. Record money you lent or borrowed.'} />
      ) : (
        <Grid items={list} keyExtractor={(l) => l.id} renderItem={(l) => <LoanCard loan={l} showBy={isAdmin || l.createdBy !== profile.id} onPress={() => navigation.navigate('LoanDetail', { id: l.id })} />} />
      )}
    </View>
  );
}
