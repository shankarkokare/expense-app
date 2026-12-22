import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Text } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Path, Circle, Rect, Line, Text as SvgText } from 'react-native-svg';
import { Card, Chips, Title, useLayout, styles as ui } from './ui';
import { colors, CATEGORIES, SUBCATEGORIES } from '../theme';
import { money, moneyShort, spentAmount, expDate } from '../utils/format';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const PERIODS = [
  { key: 'month', label: 'This Month' },
  { key: '3m', label: '3 Months' },
  { key: '6m', label: '6 Months' },
  { key: 'year', label: 'This Year' },
  { key: 'all', label: 'All Time' },
];

const BASIS = [
  { key: 'approved', label: 'All approved' },
  { key: 'paid', label: 'Paid only' },
];
const BASIS_STATUSES = {
  approved: ['approved', 'processing', 'partial', 'review', 'processed', 'settled', 'paid'],
  paid: ['partial', 'review', 'processed', 'settled', 'paid'],
};

// ---------- Donut chart ----------
function arc(cx, cy, r, a0, a1) {
  const x0 = cx + r * Math.sin(a0);
  const y0 = cy - r * Math.cos(a0);
  const x1 = cx + r * Math.sin(a1);
  const y1 = cy - r * Math.cos(a1);
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1}`;
}

export function Donut({ data, size = 190, thickness = 26 }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const cx = size / 2;
  const r = (size - thickness) / 2;
  const nonZero = data.filter((d) => d.value > 0);
  const gap = nonZero.length > 1 ? 0.03 : 0;
  let a = 0;

  return (
    <View style={{ width: size, height: size, alignSelf: 'center' }}>
      <Svg width={size} height={size}>
        <Circle cx={cx} cy={cx} r={r} stroke={colors.border} strokeWidth={thickness} fill="none" />
        {nonZero.length === 1 ? (
          <Circle cx={cx} cy={cx} r={r} stroke={nonZero[0].color} strokeWidth={thickness} fill="none" />
        ) : (
          nonZero.map((d) => {
            const sweep = (d.value / total) * Math.PI * 2;
            const path = arc(cx, cx, r, a + gap / 2, a + sweep - gap / 2);
            a += sweep;
            return <Path key={d.key} d={path} stroke={d.color} strokeWidth={thickness} fill="none" />;
          })
        )}
      </Svg>
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 12, color: colors.muted }}>Total</Text>
        <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>{moneyShort(total)}</Text>
      </View>
    </View>
  );
}

// ---------- Stacked monthly bar chart ----------
export function MonthlyBars({ months, height = 200 }) {
  const [width, setWidth] = useState(0);
  const max = Math.max(1, ...months.map((m) => m.total));
  const top = 18;
  const bottom = 22;
  const left = 4;
  const chartH = height - top - bottom;
  const slot = width ? (width - left) / months.length : 0;
  const barW = Math.min(36, slot * 0.6);

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height }}>
      {width > 0 ? (
        <Svg width={width} height={height}>
          {[0, 0.5, 1].map((g) => (
            <Line key={g} x1={0} x2={width} y1={top + chartH * (1 - g)} y2={top + chartH * (1 - g)} stroke={colors.border} strokeWidth={1} />
          ))}
          {months.map((m, i) => {
            const x = left + i * slot + (slot - barW) / 2;
            let y = top + chartH;
            return (
              <React.Fragment key={m.key}>
                {CATEGORIES.map((c) => {
                  const h = (m.values[c.key] / max) * chartH;
                  if (h <= 0) return null;
                  y -= h;
                  return <Rect key={c.key} x={x} y={y} width={barW} height={h} fill={c.color} />;
                })}
                {m.total > 0 ? (
                  <SvgText x={x + barW / 2} y={top + chartH - (m.total / max) * chartH - 5} fontSize={10} fill={colors.text} textAnchor="middle">
                    {moneyShort(m.total)}
                  </SvgText>
                ) : null}
                <SvgText x={x + barW / 2} y={height - 6} fontSize={11} fill={colors.muted} textAnchor="middle">
                  {m.label}
                </SvgText>
              </React.Fragment>
            );
          })}
        </Svg>
      ) : null}
    </View>
  );
}

// ---------- Full report: filters + donut + legend + trend + top vendors ----------
function periodStart(key) {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  if (key === 'month') return new Date(y, m, 1);
  if (key === '3m') return new Date(y, m - 2, 1);
  if (key === '6m') return new Date(y, m - 5, 1);
  if (key === 'year') return new Date(y, 0, 1);
  return null;
}

function monthBuckets(period) {
  const now = new Date();
  const count = { month: 6, '3m': 3, '6m': 6, year: now.getMonth() + 1, all: 12 }[period];
  const out = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push({
      key: `${d.getFullYear()}-${d.getMonth()}`,
      label: MONTHS[d.getMonth()],
      y: d.getFullYear(),
      m: d.getMonth(),
      values: Object.fromEntries(CATEGORIES.map((c) => [c.key, 0])),
      total: 0,
    });
  }
  return out;
}

export function SpendReport({ expenses, title = 'Spending by category' }) {
  const { isTablet } = useLayout();
  const [period, setPeriod] = useState('month');
  const [basis, setBasis] = useState('approved');
  const [chart, setChart] = useState('category');

  const r = useMemo(() => {
    const statuses = BASIS_STATUSES[basis];
    const counted = expenses.filter((e) => statuses.includes(e.status));
    const start = periodStart(period);
    const inPeriod = counted.filter((e) => !start || expDate(e) >= start);

    const byCat = CATEGORIES.map((c) => {
      const list = inPeriod.filter((e) => e.category === c.key);
      return { ...c, value: list.reduce((s, e) => s + spentAmount(e), 0), count: list.length };
    });
    const total = byCat.reduce((s, c) => s + c.value, 0);

    const months = monthBuckets(period);
    counted.forEach((e) => {
      const d = expDate(e);
      const b = months.find((mm) => mm.y === d.getFullYear() && mm.m === d.getMonth());
      if (b) {
        const cat = b.values[e.category] !== undefined ? e.category : 'other';
        b.values[cat] += spentAmount(e);
        b.total += spentAmount(e);
      }
    });

    const vendors = {};
    inPeriod.forEach((e) => {
      vendors[e.vendorName] = (vendors[e.vendorName] || 0) + spentAmount(e);
    });
    const topVendors = Object.entries(vendors)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    // Child expenses split by type (Education / Hospital / Games / Purchase)
    const childList = inPeriod.filter((e) => e.category === 'child');
    const childTotal = childList.reduce((s, e) => s + spentAmount(e), 0);
    // Grouped by the chosen expense item (School fees, Stationery…); older requests by their type
    const PALETTE = ['#3949AB', '#E53935', '#8E24AA', '#FB8C00', '#00897B', '#6D4C41', '#1E88E5', '#C0CA33'];
    const childGroups = {};
    childList.forEach((e) => {
      const old = SUBCATEGORIES.child.find((t) => t.key === e.subType);
      const label = old ? old.label : e.subTypeLabel || 'Other';
      if (!childGroups[label]) childGroups[label] = { key: label, label, icon: old ? old.icon : 'happy-outline', value: 0, count: 0 };
      childGroups[label].value += spentAmount(e);
      childGroups[label].count += 1;
    });
    const childByType = Object.values(childGroups)
      .sort((a, b) => b.value - a.value)
      .map((g, i) => ({ ...g, color: PALETTE[i % PALETTE.length] }));
    // Farm expenses by type (Fertilizer / Labour cost / …)
    const farmTypes = {};
    inPeriod
      .filter((e) => e.category === 'farm')
      .forEach((e) => {
        const k = e.subTypeLabel || 'Not specified';
        farmTypes[k] = (farmTypes[k] || 0) + spentAmount(e);
      });
    const fertilizers = {};
    inPeriod
      .filter((e) => e.category === 'farm' && (e.subType === 'fertilizer' || e.fertilizerName))
      .forEach((e) => {
        const spent = spentAmount(e);
        if (Array.isArray(e.items) && e.items.length && Number(e.amount) > 0) {
          // split by fertilizer line (scaled to the amount actually paid)
          e.items.forEach((it) => {
            fertilizers[it.itemName] = (fertilizers[it.itemName] || 0) + (Number(it.amount || 0) * spent) / Number(e.amount);
          });
        } else if (e.fertilizerName) {
          fertilizers[e.fertilizerName] = (fertilizers[e.fertilizerName] || 0) + spent;
        }
      });
    const childNames = {};
    childList.forEach((e) => {
      if (e.childName) childNames[e.childName] = (childNames[e.childName] || 0) + spentAmount(e);
    });

    return {
      farmTypes: Object.entries(farmTypes).sort((a, b) => b[1] - a[1]),
      fertilizers: Object.entries(fertilizers).sort((a, b) => b[1] - a[1]),
      byCat, total, months, topVendors, childTotal, childByType, childNames: Object.entries(childNames).sort((a, b) => b[1] - a[1]) };
  }, [expenses, period, basis]);

  const trendTitle = period === 'month' ? 'Last 6 months' : period === 'all' ? 'Last 12 months' : 'Monthly trend';

  const cats = r.byCat.filter((c) => c.value > 0).sort((a, b) => b.value - a.value);
  const donutCard = (
    <Card style={{ flex: 1, padding: 18 }}>
      {cats.length ? <Donut data={r.byCat} size={200} thickness={28} /> : null}
      <View style={{ marginTop: cats.length ? 18 : 0 }}>
        {cats.length === 0 ? <Text style={{ color: colors.muted, textAlign: 'center', paddingVertical: 20 }}>No spending in this period.</Text> : null}
        {cats.map((c) => {
          const pct = r.total ? c.value / r.total : 0;
          return (
            <View key={c.key} style={{ marginBottom: 14 }}>
              <View style={[ui.row, { marginBottom: 6 }]}>
                <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: c.color + '1F', alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
                  <Ionicons name={c.icon} size={18} color={c.color} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '700' }}>{c.label}</Text>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>{c.count} expense{c.count === 1 ? '' : 's'}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ color: colors.text, fontWeight: '800' }}>{money(c.value)}</Text>
                  <Text style={{ color: c.color, fontSize: 12, fontWeight: '700' }}>{Math.round(pct * 100)}%</Text>
                </View>
              </View>
              <View style={{ height: 8, backgroundColor: c.color + '1A', borderRadius: 4, marginLeft: 44 }}>
                <View style={{ height: 8, width: `${Math.max(2, pct * 100)}%`, backgroundColor: c.color, borderRadius: 4 }} />
              </View>
            </View>
          );
        })}
      </View>
    </Card>
  );

  const trendCard = (
    <Card style={{ flex: 1 }}>
      <Text style={{ fontWeight: '700', color: colors.text, marginBottom: 8 }}>{trendTitle}</Text>
      <MonthlyBars months={r.months} />
      <View style={[ui.row, { justifyContent: 'center', marginTop: 8, flexWrap: 'wrap' }]}>
        {CATEGORIES.map((c) => (
          <View key={c.key} style={[ui.row, { marginHorizontal: 8 }]}>
            <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: c.color, marginRight: 5 }} />
            <Text style={{ fontSize: 12, color: colors.muted }}>{c.label}</Text>
          </View>
        ))}
      </View>
      {r.topVendors.length ? (
        <View style={{ marginTop: 16 }}>
          <Text style={{ fontWeight: '700', color: colors.text, marginBottom: 6 }}>Top vendors</Text>
          {r.topVendors.map(([name, amt]) => (
            <View key={name} style={[ui.row, { justifyContent: 'space-between', paddingVertical: 4 }]}>
              <Text style={{ color: colors.text, flex: 1 }} numberOfLines={1}>{name}</Text>
              <Text style={{ color: colors.text }}>{money(amt)}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  );

  const farmTotal = r.farmTypes.reduce((t, [, v]) => t + v, 0);
  const farmCard = farmTotal > 0 ? (
    <Card>
      <View style={[ui.row, { justifyContent: 'space-between', marginBottom: 10 }]}>
        <Text style={{ fontWeight: '700', color: colors.text }}>Farm expenses by type</Text>
        <Text style={{ fontWeight: '700', color: colors.text }}>{money(farmTotal)}</Text>
      </View>
      {r.farmTypes.map(([label, v]) => (
        <View key={label} style={{ marginBottom: 10 }}>
          <View style={[ui.row, { justifyContent: 'space-between', marginBottom: 4 }]}>
            <Text style={{ color: colors.text, fontWeight: '600' }}>{label}</Text>
            <Text style={{ color: colors.text }}>
              {money(v)}
              <Text style={{ color: colors.muted }}>  {Math.round((v / farmTotal) * 100)}%</Text>
            </Text>
          </View>
          <View style={{ height: 8, backgroundColor: colors.border, borderRadius: 4 }}>
            <View style={{ height: 8, width: `${(v / farmTotal) * 100}%`, backgroundColor: '#1B7F5A', borderRadius: 4 }} />
          </View>
        </View>
      ))}
      {r.fertilizers.length ? (
        <View style={{ marginTop: 6, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
          <Text style={{ color: colors.muted, fontSize: 12, marginBottom: 4 }}>FERTILIZERS</Text>
          {r.fertilizers.map(([name, v]) => (
            <View key={name} style={[ui.row, { justifyContent: 'space-between', paddingVertical: 3 }]}>
              <Text style={{ color: colors.text }}>{name}</Text>
              <Text style={{ color: colors.text }}>{money(v)}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  ) : null;

  const childCard = r.childTotal > 0 ? (
    <Card>
      <View style={[ui.row, { justifyContent: 'space-between', marginBottom: 10 }]}>
        <Text style={{ fontWeight: '700', color: colors.text }}>Child expenses by type</Text>
        <Text style={{ fontWeight: '700', color: colors.text }}>{money(r.childTotal)}</Text>
      </View>
      {r.childByType.map((t) => {
        const pct = r.childTotal ? t.value / r.childTotal : 0;
        return (
          <View key={t.key} style={{ marginBottom: 10 }}>
            <View style={[ui.row, { justifyContent: 'space-between', marginBottom: 4 }]}>
              <View style={ui.row}>
                <Ionicons name={t.icon} size={16} color={t.color} style={{ marginRight: 6 }} />
                <Text style={{ color: colors.text, fontWeight: '600' }}>{t.label}</Text>
                <Text style={{ color: colors.muted, marginLeft: 6 }}>({t.count})</Text>
              </View>
              <Text style={{ color: colors.text }}>
                {money(t.value)}
                <Text style={{ color: colors.muted }}>  {Math.round(pct * 100)}%</Text>
              </Text>
            </View>
            <View style={{ height: 8, backgroundColor: colors.border, borderRadius: 4 }}>
              <View style={{ height: 8, width: `${pct * 100}%`, backgroundColor: t.color, borderRadius: 4 }} />
            </View>
          </View>
        );
      })}
      {r.childNames.length > 1 ? (
        <View style={{ marginTop: 6, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
          {r.childNames.map(([name, amt]) => (
            <View key={name} style={[ui.row, { justifyContent: 'space-between', paddingVertical: 3 }]}>
              <Text style={{ color: colors.text }}>{name}</Text>
              <Text style={{ color: colors.text }}>{money(amt)}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  ) : null;

  const count = r.byCat.reduce((t, c) => t + c.count, 0);
  const top = cats[0];
  const views = [
    { key: 'category', label: 'Categories', icon: 'pie-chart-outline' },
    { key: 'trend', label: 'Trend', icon: 'bar-chart-outline' },
    ...(farmCard ? [{ key: 'farm', label: 'Farm', icon: 'leaf-outline' }] : []),
    ...(childCard ? [{ key: 'child', label: 'Child', icon: 'happy-outline' }] : []),
  ];
  return (
    <View>
      <Title>{title}</Title>
      <Chips options={PERIODS} value={period} onChange={setPeriod} />

      {/* headline */}
      <View style={{ backgroundColor: colors.primaryDark, borderRadius: 24, padding: 20, marginBottom: 14, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', right: -40, top: -40, width: 160, height: 160, borderRadius: 80, backgroundColor: 'rgba(255,255,255,0.08)' }} />
        <View style={{ position: 'absolute', right: 50, bottom: -60, width: 120, height: 120, borderRadius: 60, backgroundColor: 'rgba(255,255,255,0.06)' }} />
        <Text style={{ color: 'rgba(255,255,255,0.8)', fontWeight: '600' }}>Total spent · {(PERIODS.find((p) => p.key === period) || {}).label}</Text>
        <Text style={{ color: '#fff', fontSize: 34, fontWeight: '800', marginTop: 4 }}>{money(r.total)}</Text>
        <View style={[ui.row, { marginTop: 12 }]}>
          <View style={{ backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6, marginRight: 8 }}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>{count} expense{count === 1 ? '' : 's'}</Text>
          </View>
          {top ? (
            <View style={{ backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6, flexShrink: 1 }}>
              <Text style={{ color: '#fff', fontWeight: '700' }} numberOfLines={1}>
                Most on {top.label} · {r.total ? Math.round((top.value / r.total) * 100) : 0}%
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      <Chips options={BASIS} value={basis} onChange={setBasis} />
      <Chips options={views} value={views.some((v) => v.key === chart) ? chart : 'category'} onChange={setChart} />
      {chart === 'trend' ? trendCard : chart === 'farm' && farmCard ? farmCard : chart === 'child' && childCard ? childCard : donutCard}
    </View>
  );
}
