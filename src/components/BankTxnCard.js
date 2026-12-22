import React from 'react';
import { View } from 'react-native';
import { Text } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { Card, Badge, styles as ui } from './ui';
import { colors, BANK_TXN_STATUS } from '../theme';
import { money, fmtDate, catLabel } from '../utils/format';

export default function BankTxnCard({ txn: t, onPress, showBy }) {
  return (
    <Card onPress={onPress}>
      <View style={[ui.row, { justifyContent: 'space-between', marginBottom: 4 }]}>
        <View style={[ui.row, { flex: 1, marginRight: 8 }]}>
          <Ionicons name="card-outline" size={18} color={colors.primary} style={{ marginRight: 6 }} />
          <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text, flex: 1 }} numberOfLines={1}>{t.merchant}</Text>
        </View>
        <Text style={{ fontSize: 16, fontWeight: '700', color: colors.danger }}>-{money(t.amount)}</Text>
      </View>
      <Text style={{ color: colors.muted, fontSize: 13 }}>
        {t.bank}
        {t.account ? ` ··${t.account}` : ''} · {t.mode} · {fmtDate(t.date)}
      </Text>
      {showBy ? <Text style={{ color: colors.muted, fontSize: 13, marginTop: 2 }}>From {t.createdByName}'s phone</Text> : null}
      <View style={[ui.row, { justifyContent: 'space-between', marginTop: 8 }]}>
        <Badge meta={BANK_TXN_STATUS[t.status]} />
        {t.suggested && t.status === 'pending' ? (
          <Text style={{ color: colors.muted, fontSize: 12 }}>Suggested: {catLabel(t.suggested)}</Text>
        ) : null}
      </View>
    </Card>
  );
}
