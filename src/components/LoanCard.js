import React from 'react';
import { View } from 'react-native';
import { Text } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { Card, Badge, styles as ui } from './ui';
import { colors, LOAN_COLORS, LOAN_PARTIES } from '../theme';
import { money, fmtDate } from '../utils/format';
import { computeLoan, rateText } from '../utils/loan';

export default function LoanCard({ loan: l, onPress, showBy }) {
  const c = computeLoan(l);
  const color = LOAN_COLORS[l.type];
  const party = LOAN_PARTIES.find((p) => p.key === l.partyType) || LOAN_PARTIES[2];
  const status =
    l.status === 'closed'
      ? { label: 'Closed', color: '#7F8C8D' }
      : c.overdue
      ? { label: `Overdue ${c.overdueDays}d`, color: colors.danger }
      : { label: l.type === 'lent' ? 'To receive' : 'To pay', color };

  return (
    <Card onPress={onPress}>
      <View style={[ui.row, { justifyContent: 'space-between', marginBottom: 4 }]}>
        <View style={[ui.row, { flex: 1, marginRight: 8 }]}>
          <Ionicons name={l.type === 'lent' ? 'arrow-up-circle' : 'arrow-down-circle'} size={22} color={color} style={{ marginRight: 6 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }} numberOfLines={1}>{l.partyName}</Text>
            <Text style={{ fontSize: 12, color: colors.muted }}>
              {l.type === 'lent' ? 'Lent to' : 'Borrowed from'} · {party.label}
            </Text>
          </View>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ fontSize: 16, fontWeight: '800', color: l.status === 'closed' ? colors.muted : color }}>{money(c.outstanding)}</Text>
          <Text style={{ fontSize: 11, color: colors.muted }}>outstanding</Text>
        </View>
      </View>
      <Text style={{ color: colors.muted, fontSize: 13, marginTop: 4 }}>
        {money(l.principal)} on {fmtDate(l.startDate)} · {rateText(l).split(' · ')[0]}
        {c.interestAccrued ? ` · Interest ${money(c.interestAccrued)}` : ''}
      </Text>
      {l.interestType === 'emi' && l.emiState && l.status === 'active' ? (
        <Text style={{ color: c.emiDue ? colors.warning : colors.primaryDark, fontSize: 13, marginTop: 4, fontWeight: '600' }}>
          {c.emiDue ? `EMI check pending (due ${fmtDate(l.emiState.nextDueDate)})` : `Next EMI ${money(l.repayment.emiAmount)} on ${fmtDate(l.emiState.nextDueDate)}`}
          {l.emiState.remainingMonths ? ` · ${l.emiState.remainingMonths} months left` : ''}
        </Text>
      ) : null}
      {showBy ? <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>Created by {l.createdByName}</Text> : null}
      <View style={[ui.row, { justifyContent: 'space-between', marginTop: 8 }]}>
        <Badge meta={status} />
        {l.dueDate && l.status === 'active' ? <Text style={{ color: c.overdue ? colors.danger : colors.muted, fontSize: 12 }}>Due {fmtDate(l.dueDate)}</Text> : null}
      </View>
    </Card>
  );
}
