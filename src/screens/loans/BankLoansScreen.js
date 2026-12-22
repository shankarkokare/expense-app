import React, { useState } from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useBankLoans } from '../../hooks';
import { Screen, Empty, Loader } from '../../components/ui';
import { colors } from '../../theme';
import { money, fmtDate } from '../../utils/format';
import { canLoans } from '../../utils/access';
import { LOAN_TYPES, loanType, alertsOf, whenText, mask } from './loanShared';

const shadow = { shadowColor: '#0B3D2A', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2 };

// Loans landing: totals, what is due soon, one tile per loan type, then the loans
export default function BankLoansScreen({ navigation }) {
  const { profile } = useAuth();
  const ok = canLoans(profile);
  const loans = useBankLoans(ok);
  const [type, setType] = useState(null);
  if (!ok)
    return (
      <Screen>
        <Empty icon="lock-closed-outline" text="Loans are not switched on for you. Ask the admin to give you access." />
      </Screen>
    );
  if (!loans) return <Loader />;
  const active = loans.filter((l) => l.status !== 'closed');
  const pending = active.reduce((t, l) => t + (Number(l.principalPending) || 0), 0);
  const emi = active.reduce((t, l) => t + (Number(l.emi) || 0), 0);
  const alerts = active.flatMap((l) => alertsOf(l).map((a) => ({ ...a, loan: l }))).sort((a, b) => a.n - b.n);
  const shown = loans.filter((l) => !type || l.type === type).sort((a, b) => (a.status === 'closed') - (b.status === 'closed'));
  const types = LOAN_TYPES.filter((t) => ['gold', 'home', 'personal'].includes(t.key) || loans.some((l) => l.type === t.key));
  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <View style={{ backgroundColor: '#3C4A43', borderRadius: 26, padding: 18, marginBottom: 14, overflow: 'hidden' }}>
          <View style={{ position: 'absolute', right: -30, top: -40, width: 120, height: 120, borderRadius: 60, backgroundColor: 'rgba(255,255,255,0.08)' }} />
          <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 12 }}>Principal still to repay</Text>
          <Text style={{ color: '#fff', fontSize: 30, fontWeight: '800' }}>{money(pending)}</Text>
          <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 12 }}>
            {active.length} active loan{active.length === 1 ? '' : 's'} · EMIs {money(emi)} / month
          </Text>
        </View>
        {alerts.length ? (
          <View style={[{ backgroundColor: '#fff', borderRadius: 20, paddingHorizontal: 14, marginBottom: 14 }, shadow]}>
            {alerts.slice(0, 4).map((a, i) => (
              <TouchableOpacity key={a.loan.id + a.label} onPress={() => navigation.navigate('BankLoanDetail', { id: a.loan.id })} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderTopWidth: i ? 1 : 0, borderTopColor: '#EEF1EF' }}>
                <Ionicons name="alarm-outline" size={18} color={a.c} style={{ marginRight: 10 }} />
                <Text style={{ flex: 1, color: colors.text, fontWeight: '700' }} numberOfLines={1}>
                  {a.label} · {a.loan.lender}
                </Text>
                <Text style={{ fontSize: 12, fontWeight: '800', color: a.c }}>{whenText(a.n)}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
          {types.map((t) => {
            const list = active.filter((l) => l.type === t.key);
            const on = type === t.key;
            return (
              <TouchableOpacity key={t.key} onPress={() => setType(on ? null : t.key)} activeOpacity={0.85} style={[{ width: '31.5%', backgroundColor: on ? t.color : '#fff', borderRadius: 20, padding: 12, marginBottom: 10 }, shadow]}>
                <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: on ? 'rgba(255,255,255,0.25)' : t.color + '18', alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={t.icon} size={18} color={on ? '#fff' : t.color} />
                </View>
                <Text style={{ marginTop: 8, fontWeight: '800', fontSize: 13, color: on ? '#fff' : colors.text }} numberOfLines={1}>
                  {t.label}
                </Text>
                <Text style={{ fontSize: 11, color: on ? 'rgba(255,255,255,0.9)' : colors.muted }} numberOfLines={1}>
                  {list.length ? money(list.reduce((s, l) => s + (Number(l.principalPending) || 0), 0)) : 'None'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text, marginVertical: 8 }}>{type ? loanType(type).label + 's' : 'All loans'}</Text>
        {shown.length ? null : <Empty icon="cash-outline" text="No loans here yet. Tap + Loan to add one." />}
        {shown.map((l) => {
          const t = loanType(l.type);
          const paid = Number(l.loanAmount) ? Math.max(0, Math.min(1, 1 - (Number(l.principalPending) || 0) / Number(l.loanAmount))) : 0;
          const al = alertsOf(l)[0];
          return (
            <TouchableOpacity key={l.id} onPress={() => navigation.navigate('BankLoanDetail', { id: l.id })} activeOpacity={0.85} style={[{ backgroundColor: '#fff', borderRadius: 20, padding: 14, marginBottom: 10, opacity: l.status === 'closed' ? 0.55 : 1 }, shadow]}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: t.color, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
                  <Ionicons name={t.icon} size={20} color="#fff" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }} numberOfLines={1}>
                    {l.lender}
                  </Text>
                  <Text style={{ fontSize: 11, color: colors.muted }} numberOfLines={1}>
                    {t.label}
                    {l.accountNo ? ' · ' + mask(l.accountNo) : ''}
                    {l.status === 'closed' ? ' · closed' : ''}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>{money(l.principalPending || 0)}</Text>
                  <Text style={{ fontSize: 10, color: colors.muted }}>pending</Text>
                </View>
              </View>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: '#EEF1EF', marginTop: 10, overflow: 'hidden' }}>
                <View style={{ width: `${Math.round(paid * 100)}%`, height: 6, backgroundColor: t.color }} />
              </View>
              <View style={{ flexDirection: 'row', marginTop: 6 }}>
                <Text style={{ flex: 1, fontSize: 11, color: colors.muted }}>
                  {Number(l.emi) ? `EMI ${money(l.emi)}${l.emiDay ? ' on ' + l.emiDay + 'th' : ''}` : l.interestDate ? `Interest due ${fmtDate(l.interestDate)}` : `Loan ${money(l.loanAmount || 0)}`}
                </Text>
                {al ? <Text style={{ fontSize: 11, fontWeight: '800', color: al.c }}>{al.label} {whenText(al.n)}</Text> : null}
              </View>
            </TouchableOpacity>
          );
        })}
        <View style={{ height: 80 }} />
      </Screen>
      <TouchableOpacity onPress={() => navigation.navigate('BankLoanForm', { type: type || 'gold' })} activeOpacity={0.85} style={{ position: 'absolute', right: 20, bottom: 28, flexDirection: 'row', alignItems: 'center', backgroundColor: '#3C4A43', borderRadius: 24, paddingHorizontal: 18, paddingVertical: 13, elevation: 6 }}>
        <Ionicons name="add" size={20} color="#fff" />
        <Text style={{ color: '#fff', fontWeight: '800', marginLeft: 6 }}>Loan</Text>
      </TouchableOpacity>
    </View>
  );
}
