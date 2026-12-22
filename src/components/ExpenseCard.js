import React from 'react';
import { View } from 'react-native';
import { Text } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { Card, Badge, styles as ui } from './ui';
import { colors, STATUS } from '../theme';
import { money, fmtDate, catOf, subOf, catLabel, spentAmount, expTitle } from '../utils/format';

function Tag({ icon, color, text }) {
  return (
    <View style={[ui.row, { backgroundColor: color + '14', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, marginRight: 6, marginBottom: 6, maxWidth: '100%' }]}>
      <Ionicons name={icon} size={12} color={color} style={{ marginRight: 4 }} />
      <Text style={{ color, fontSize: 12, fontWeight: '600' }} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

// Request card: coloured status stripe, title + amount, details, tags, status
export default function ExpenseCard({ expense: e, onPress, showRequester, showSupervisor, hideEvent, hideCrop }) {
  const cat = catOf(e.category);
  const sub = subOf(e.category, e.subType);
  const st = STATUS[e.status] || { color: colors.muted };
  const who = showRequester ? `By ${e.requestedByName}` : e.raisedByName ? `For ${e.requestedByName}` : '';

  return (
    <Card onPress={onPress} style={{ padding: 0, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row' }}>
        <View style={{ width: 5, backgroundColor: st.color }} />
        <View style={{ flex: 1, padding: 14 }}>
          <View style={[ui.row, { alignItems: 'flex-start' }]}>
            <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: (cat.color || colors.primary) + '18', alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
              <Ionicons name={sub ? sub.icon : cat.icon} size={20} color={cat.color || colors.primary} />
            </View>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }} numberOfLines={2}>
                {expTitle(e)}
              </Text>
              <Text style={{ color: colors.muted, fontSize: 13, marginTop: 2 }} numberOfLines={1}>
                {catLabel(e)}
                {e.childName ? ` · ${e.childName}` : ''}
                {e.personName ? ` · ${e.personName}` : ''}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text }}>{spentAmount(e) > 0 ? money(spentAmount(e)) : 'As per bill'}</Text>
              <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>{fmtDate(e.expenseDate || e.createdAt)}</Text>
            </View>
          </View>

          <Text style={{ color: colors.muted, fontSize: 13, marginTop: 8 }} numberOfLines={1}>
            <Ionicons name="storefront-outline" size={12} /> {e.vendorId ? e.vendorName : 'No vendor'}
            {e.items?.length > 1 ? `  ·  ${e.items.length} items` : ''}
            {who ? `  ·  ${who}` : ''}
            {e.raisedByName ? ` (raised by ${e.raisedByName})` : ''}
          </Text>

          {(e.eventName && !hideEvent) || (e.cropName && !hideCrop) || (showSupervisor && e.supervisorName) ? (
            <View style={[ui.row, { flexWrap: 'wrap', marginTop: 8 }]}>
              {e.eventName && !hideEvent ? <Tag icon="calendar" color="#7B4DD6" text={e.eventName} /> : null}
              {e.cropName && !hideCrop ? <Tag icon="leaf" color={colors.primary} text={e.cropName} /> : null}
              {showSupervisor && e.supervisorName ? <Tag icon="person" color={colors.info} text={e.supervisorName} /> : null}
            </View>
          ) : null}

          <View style={[ui.row, { justifyContent: 'space-between', marginTop: 8 }]}>
            <Badge meta={STATUS[e.status]} />
            {e.bills?.length ? (
              <View style={ui.row}>
                <Ionicons name="attach" size={16} color={colors.muted} />
                <Text style={{ color: colors.muted, fontSize: 13 }}>{e.bills.length}</Text>
              </View>
            ) : null}
          </View>
        </View>
      </View>
    </Card>
  );
}
