import React from 'react';
import { View, ScrollView } from 'react-native';
import { Text } from '../../i18n/Text';
import { usePlan } from '../../hooks';
import { Screen, Empty, Loader } from '../../components/ui';
import { colors } from '../../theme';
import { valueAmount, overPeriod, costTotals, cheapestIndex, lakh, FREQS } from '../../utils/costs';
import { shadow } from './planShared';

const COST = '#C0392B';
const GREEN = '#1B7F5A';

// Cost table: every cost item × every location over the period, cheapest green, totals at the bottom
export default function CostCompare({ route }) {
  const { eventId, actId, subId } = route.params;
  const plan = usePlan(eventId);
  if (!plan) return <Loader />;
  const a = plan.find((p) => p.id === actId);
  const an = a && (a.subs || []).find((s) => s.id === subId);
  if (!an) return <Empty text="This analysis was deleted." />;
  const opts = an.options || [];
  const months = Number(an.months) || 12;
  const costs = (a.costs || {})[subId] || {};
  const groups = an.costGroups || [];
  const t = costTotals(groups, opts, costs, months);
  if (!opts.length || !t.items.length) return <Empty icon="calculator-outline" text="Add locations and cost items, then fill in the amounts." />;
  const W = 96;
  const best = t.ranked[0];
  const cell = (txt, on, bold) => (
    <Text style={{ width: W, textAlign: 'center', fontSize: 12, fontWeight: on || bold ? '800' : '600', color: on ? GREEN : colors.text }} numberOfLines={1}>
      {txt}
      {on ? ' ✓' : ''}
    </Text>
  );
  return (
    <Screen>
      <Text style={{ fontSize: 12, color: colors.muted, marginBottom: 10 }}>Over {months} months · cheapest in each row is green · — = not entered{t.partial ? ` · overall cheapest compares only the ${t.commonCount} costs entered for all` : ''}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={[{ backgroundColor: '#fff', borderRadius: 20, padding: 12 }, shadow]}>
          <View style={{ flexDirection: 'row', paddingBottom: 8 }}>
            <View style={{ width: 120 }} />
            {opts.map((o) => (
              <Text key={o.id} style={{ width: W, textAlign: 'center', fontWeight: '800', fontSize: 12, color: colors.text }} numberOfLines={2}>
                {o.name}
              </Text>
            ))}
          </View>
          {groups.map((g) => (
            <View key={g.id}>
              <Text style={{ fontSize: 11, fontWeight: '800', color: g.color || COST, paddingTop: 10, paddingBottom: 4 }}>{g.name}</Text>
              {(g.items || []).map((x) => {
                const b = cheapestIndex(x, opts, costs);
                return (
                  <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#EEF1EF' }}>
                    <View style={{ width: 120 }}>
                      <Text style={{ fontSize: 12, color: colors.text }} numberOfLines={2}>
                        {x.name}
                      </Text>
                      <Text style={{ fontSize: 10, color: colors.muted }}>{x.freq === 'once' ? 'one-time' : x.freq === 'monthly' ? `×${months}` : `×${(months / 12).toFixed(months % 12 ? 1 : 0)} yr`}</Text>
                    </View>
                    {opts.map((o, i) => {
                      const v = overPeriod(x, valueAmount((costs[o.id] || {})[x.id]), months);
                      return <React.Fragment key={o.id}>{cell(v == null ? '—' : lakh(v), i === b)}</React.Fragment>;
                    })}
                  </View>
                );
              })}
            </View>
          ))}
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderTopWidth: 2, borderTopColor: COST, marginTop: 6 }}>
            <Text style={{ width: 120, fontWeight: '800', color: colors.text }}>Total {months} mo</Text>
            {t.rows.map((r) => (
              <Text key={r.id} style={{ width: W, textAlign: 'center', fontSize: 15, fontWeight: '800', color: best && r.id === best.id ? GREEN : colors.text }}>
                {lakh(r.total)}
                {r.missing ? <Text style={{ fontSize: 10, color: COST }}>{'\n'}{r.missing} missing</Text> : null}
              </Text>
            ))}
          </View>
          <View style={{ flexDirection: 'row', paddingVertical: 6 }}>
            <Text style={{ width: 120, fontSize: 11, color: colors.muted }}>One-time</Text>
            {t.rows.map((r) => <React.Fragment key={r.id}>{cell(lakh(r.once), false)}</React.Fragment>)}
          </View>
          <View style={{ flexDirection: 'row', paddingVertical: 6 }}>
            <Text style={{ width: 120, fontSize: 11, color: colors.muted }}>Per month</Text>
            {t.rows.map((r) => <React.Fragment key={r.id}>{cell(lakh(r.perMonth), false)}</React.Fragment>)}
          </View>
        </View>
      </ScrollView>
    </Screen>
  );
}
