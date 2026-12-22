import React from 'react';
import { View } from 'react-native';
import { Text } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { Card, Badge, styles as ui } from './ui';
import { colors, CROP_STATUS } from '../theme';
import { fmtDate, diffDays, todayISO, fmtArea, money } from '../utils/format';
import { saleSummary, cropStage } from '../utils/cropSales';

// Progress text + fraction for a crop
export function cropProgress(c) {
  const today = todayISO();
  const stage = cropStage(c);
  if (stage === 'sell_awaiting' || stage === 'sold') {
    const s = saleSummary(c);
    const stock = s.harvestQty ? `${s.remaining} ${s.unit} in stock` : '';
    if (stage === 'sold') return { pct: 1, text: `Harvested & sold · ${money(s.revenue)}`, color: colors.primary };
    if (!s.sales.length) return { pct: 1, text: `Harvested ${fmtDate(c.harvestedOn)} · awaiting sale${stock ? ' · ' + stock : ''}`, color: colors.warning };
    return { pct: 1, text: `Sold ${money(s.revenue)} so far${stock ? ' · ' + stock : ''} · awaiting sale`, color: colors.warning };
  }
  if (c.status === 'cancelled') return { pct: 0, text: 'Cancelled', color: colors.muted };
  const elapsed = diffDays(c.startDate, today);
  const left = diffDays(today, c.expectedEndDate);
  if (elapsed < 0) return { pct: 0, text: `Starts in ${-elapsed} day${elapsed === -1 ? '' : 's'}`, color: colors.muted };
  if (left < 0) return { pct: 1, text: `Harvest overdue by ${-left} day${left === -1 ? '' : 's'}`, color: colors.danger };
  const pct = Math.min(1, elapsed / Math.max(1, c.durationDays));
  return {
    pct,
    text: left === 0 ? 'Harvest due today' : `Day ${elapsed + 1} of ${c.durationDays} · ${left} day${left === 1 ? '' : 's'} left`,
    color: left <= 7 ? colors.warning : colors.primary,
  };
}

export default function CropCard({ crop: c, onPress, showFarm }) {
  const p = cropProgress(c);
  return (
    <Card onPress={onPress}>
      <View style={[ui.row, { justifyContent: 'space-between', marginBottom: 4 }]}>
        <View style={[ui.row, { flex: 1, marginRight: 8 }]}>
          <Ionicons name="leaf" size={18} color={colors.primary} style={{ marginRight: 6 }} />
          <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text, flex: 1 }} numberOfLines={1}>
            {c.cropName}
            {c.variety ? <Text style={{ fontWeight: '400', color: colors.muted }}> · {c.variety}</Text> : null}
          </Text>
        </View>
        <Badge meta={CROP_STATUS[cropStage(c)]} />
      </View>
      <Text style={{ color: colors.muted, fontSize: 13 }}>
        {showFarm ? `${c.farmName} (${c.farmCode}) · ` : ''}
        {c.area ? `${fmtArea(c.area, c.unit)} · ` : ''}
        {fmtDate(c.startDate)} → {fmtDate(c.expectedEndDate)}
      </Text>
      <View style={{ height: 6, backgroundColor: colors.border, borderRadius: 3, marginTop: 10 }}>
        <View style={{ height: 6, width: `${p.pct * 100}%`, backgroundColor: p.color, borderRadius: 3 }} />
      </View>
      <Text style={{ color: p.color, fontSize: 13, marginTop: 5, fontWeight: '600' }}>{p.text}</Text>
    </Card>
  );
}
