import React, { useState } from 'react';
import { View, TouchableOpacity, Alert } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { usePlan } from '../../hooks';
import { updatePlanItem, newId } from '../../services/plan';
import { Screen, Input, Button, Empty, Loader } from '../../components/ui';
import Sheet from '../../components/Sheet';
import { colors } from '../../theme';
import { money } from '../../utils/format';
import { voiceCall } from '../../utils/call';
import { SUB_TEMPLATES, overall } from '../../utils/analysis';
import { COST_TEMPLATES, costTotals, costPoints, lakh } from '../../utils/costs';
import { PURPLE, shadow, Pill, Stars, PointList } from './planShared';

const WORDS = ['Location', 'Vendor', 'Machine', 'Option'];
const blankOpt = () => ({ id: newId(), name: '', price: '', contact: '', phone: '', rating: 0, pros: [], cons: [], note: '' });

// Analysis sub-activity (e.g. Finalise location): the options, factor groups (labour, raw material…), and the result
export default function AnalysisDetail({ navigation, route }) {
  const { profile } = useAuth();
  const { eventId, actId, subId } = route.params;
  const plan = usePlan(eventId);
  const [tab, setTab] = useState('opts');
  const [sheet, setSheet] = useState(null); // option | group | compare | rename
  const [d, setD] = useState({});
  const [pick, setPick] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const a = plan && plan.find((p) => p.id === actId);
  const an = a && (a.subs || []).find((s) => s.id === subId);
  React.useEffect(() => {
    if (an) navigation.setOptions({ title: an.name });
  }, [an?.name]);
  if (!plan) return <Loader />;
  if (!a || !an) return <Empty text="This analysis was deleted." />;

  const word = an.optionWord || 'Location';
  const opts = an.options || [];
  const groups = an.groups || [];
  const values = (a.values || {})[subId] || {};
  const res = overall(groups, opts, values);
  const months = Number(an.months) || 12;
  const costGroups = an.costGroups || [];
  const ct = costTotals(costGroups, opts, (a.costs || {})[subId] || {}, months);
  const hasRating = res.subs.length > 0;
  const hasCost = ct.items.length > 0 && ct.ranked.some((r) => r.total > 0);
  const wRating = an.ratingWeight == null ? 60 : Number(an.ratingWeight);
  const combined = opts
    .map((o) => {
      const r = (res.rows.find((x) => x.id === o.id) || {}).score || 0;
      const cr = ct.rows.find((x) => x.id === o.id) || {};
      const c = cr.total || 0;
      const cp = costPoints(cr.compare || 0, ct.min);
      const score = hasRating && hasCost ? Math.round((wRating * r + (100 - wRating) * cp) / 100) : hasRating ? r : cp;
      return { id: o.id, name: o.name, rating: r, cost: c, cp, score };
    })
    .sort((x, y) => y.score - x.score);
  const addCostGroup = (t) => {
    const g = { id: newId(), name: t.name, icon: t.icon || 'cash', color: t.color || '#C0392B', items: (t.items || []).map((x) => ({ ...x, id: newId() })) };
    write({ costGroups: [...costGroups, g] });
    setD({});
    navigation.navigate('CostGroup', { eventId, actId, subId, groupId: g.id, tab: t.items && t.items.length ? 'Fill in' : 'Cost items' });
  };
  const delCostGroup = (g) =>
    Alert.alert(`Remove ${g.name}?`, 'Its cost items and amounts are removed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => write({ costGroups: costGroups.filter((x) => x.id !== g.id) }, false) },
    ]);
  const why = (o) => {
    const c = combined.find((x) => x.id === o.id) || {};
    const parts = [];
    if (hasRating) parts.push(`rating ${c.rating}/100`);
    if (hasCost) {
      const rank = ct.ranked.findIndex((x) => x.id === o.id);
      const cmp = (ct.rows.find((x) => x.id === o.id) || {}).compare || 0;
      parts.push(`cost ${lakh(c.cost)} over ${months} months${rank === 0 ? ' (cheapest)' : rank > 0 ? ` (+${lakh(cmp - ct.min)})` : ''}`);
    }
    if (hasRating && hasCost) parts.push(`combined ${c.score}/100`);
    return parts.join(' · ');
  };
  const write = async (patch, close = true) => {
    setBusy(true);
    try {
      await updatePlanItem(eventId, actId, profile, { subs: (a.subs || []).map((s) => (s.id === subId ? { ...s, ...patch } : s)) });
      if (close) setSheet(null);
    } catch (e) {
      Alert.alert('Could not save', e.message);
    } finally {
      setBusy(false);
    }
  };
  const saveOpt = () => {
    const o = { ...d, name: d.name.trim(), price: Number(d.price) || 0 };
    write({ options: opts.some((x) => x.id === o.id) ? opts.map((x) => (x.id === o.id ? o : x)) : [...opts, o] });
  };
  const removeOpt = (o) =>
    Alert.alert(`Remove ${o.name}?`, '', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => write({ options: opts.filter((x) => x.id !== o.id), ...(an.chosenId === o.id ? { chosenId: null } : {}) }) },
    ]);
  const choose = (o, why = '') => write({ chosenId: o.id, reason: why || an.reason || '' });
  const addGroup = (t) => {
    const g = { id: newId(), name: t.name, icon: t.icon || 'analytics', color: t.color || PURPLE, weight: 3, factors: (t.factors || []).map((x) => ({ ...x, id: newId() })) };
    write({ groups: [...groups, g] });
    setD({});
    navigation.navigate('FactorGroup', { eventId, actId, subId, groupId: g.id });
  };
  const delGroup = (g) =>
    Alert.alert(`Remove ${g.name}?`, 'Its factors and values are removed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => write({ groups: groups.filter((x) => x.id !== g.id) }, false) },
    ]);
  const chosen = opts.find((o) => o.id === an.chosenId);

  // simple compare (price, rating, pros, cons)
  const best = (vals, low) => {
    const ok = vals.filter((v) => v != null && v > 0);
    if (ok.length < 2) return -1;
    return vals.indexOf(low ? Math.min(...ok) : Math.max(...ok));
  };
  const rows = [
    ['Price', opts.map((o) => (o.price ? money(o.price) : '—')), best(opts.map((o) => o.price || null), true)],
    ['Rating', opts.map((o) => '★'.repeat(o.rating || 0) || '—'), best(opts.map((o) => o.rating || null), false)],
    ['Pros', opts.map((o) => String((o.pros || []).length)), best(opts.map((o) => (o.pros || []).length || null), false)],
    ['Cons', opts.map((o) => String((o.cons || []).length)), best(opts.map((o) => (o.cons || []).length + 1), true)],
    ...(hasCost ? [['Cost', opts.map((o) => lakh((ct.rows.find((r) => r.id === o.id) || {}).total || 0)), best(opts.map((o) => (ct.rows.find((r) => r.id === o.id) || {}).compare || null), true)]] : []),
    ...(res.subs.length ? [['Rating', opts.map((o) => String((res.rows.find((r) => r.id === o.id) || {}).score || 0)), best(opts.map((o) => (res.rows.find((r) => r.id === o.id) || {}).score || null), false)]] : []),
  ];

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        {chosen ? (
          <View style={{ backgroundColor: '#EAF7F0', borderRadius: 16, padding: 12, marginBottom: 12 }}>
            <Text style={{ fontSize: 12, fontWeight: '800', color: '#14603F' }}>✓ Finalised: {chosen.name}</Text>
            {an.reason ? <Text style={{ color: colors.text, marginTop: 2 }}>{an.reason}</Text> : null}
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', backgroundColor: '#E9EEEB', borderRadius: 16, padding: 4, marginBottom: 14 }}>
          {[
            ['opts', `${word}s`],
            ['groups', 'Rating'],
            ['cost', 'Cost'],
            ['result', 'Result'],
          ].map(([k, l]) => (
            <TouchableOpacity key={k} onPress={() => setTab(k)} style={{ flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 12, backgroundColor: tab === k ? (k === 'cost' ? '#C0392B' : PURPLE) : 'transparent' }}>
              <Text style={{ fontWeight: '800', fontSize: 12, color: tab === k ? '#fff' : colors.muted }} numberOfLines={1}>
                {l}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {tab === 'opts' ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
              <Text style={{ flex: 1, fontSize: 16, fontWeight: '800', color: colors.text }}>
                {word}s · {opts.length}
              </Text>
              {opts.length > 1 ? (
                <TouchableOpacity onPress={() => { setPick(an.chosenId || (res.ranked[0] && res.ranked[0].id) || opts[0].id); setReason(an.reason || ''); setSheet('compare'); }} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#F2EEFC', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 7, marginRight: 6 }}>
                  <Ionicons name="swap-vertical" size={14} color={PURPLE} />
                  <Text style={{ color: PURPLE, fontWeight: '800', fontSize: 12, marginLeft: 4 }}>Compare</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity onPress={() => { setD(blankOpt()); setSheet('option'); }} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: PURPLE, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 7 }}>
                <Ionicons name="add" size={14} color="#fff" />
                <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12, marginLeft: 3 }}>{word}</Text>
              </TouchableOpacity>
            </View>
            {opts.length ? null : <Empty icon="location-outline" text={`Add the ${word.toLowerCase()}s you are thinking about, with price, pros and cons.`} />}
            {[...opts]
              .sort((x, y) => (y.id === an.chosenId) - (x.id === an.chosenId))
              .map((o) => {
                const on = o.id === an.chosenId;
                const sc = res.subs.length ? (res.rows.find((r) => r.id === o.id) || {}).score : null;
                return (
                  <View key={o.id} style={[{ backgroundColor: '#fff', borderRadius: 20, padding: 14, marginBottom: 12, borderWidth: 2, borderColor: on ? '#1B7F5A' : 'transparent' }, shadow]}>
                    <TouchableOpacity activeOpacity={0.8} onPress={() => { setD({ ...blankOpt(), ...o, price: o.price ? String(o.price) : '' }); setSheet('option'); }} style={{ flexDirection: 'row' }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>{o.name}</Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 3 }}>
                          <Stars value={o.rating} size={13} />
                          {sc != null ? <Text style={{ fontSize: 11, color: PURPLE, fontWeight: '800', marginLeft: 6 }}>score {sc}</Text> : null}
                        </View>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>{o.price ? money(o.price) : '—'}</Text>
                        {on ? <Pill text="✓ Finalised" color="#1B7F5A" /> : null}
                      </View>
                    </TouchableOpacity>
                    {(o.pros || []).length || (o.cons || []).length ? (
                      <View style={{ flexDirection: 'row', marginTop: 10 }}>
                        <View style={{ flex: 1, backgroundColor: '#F1FAF5', borderRadius: 12, padding: 8, marginRight: 8 }}>
                          {(o.pros || []).map((p, i) => (
                            <Text key={i} style={{ fontSize: 12, color: '#14603F', paddingVertical: 1 }}>✓ {p}</Text>
                          ))}
                        </View>
                        <View style={{ flex: 1, backgroundColor: '#FDF2F1', borderRadius: 12, padding: 8 }}>
                          {(o.cons || []).map((p, i) => (
                            <Text key={i} style={{ fontSize: 12, color: '#9B2C2C', paddingVertical: 1 }}>✕ {p}</Text>
                          ))}
                        </View>
                      </View>
                    ) : null}
                    {o.note ? <Text style={{ fontSize: 12, color: colors.text, marginTop: 8 }}>{o.note}</Text> : null}
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10 }}>
                      {o.phone ? (
                        <TouchableOpacity onPress={() => voiceCall(o.phone, o.contact || o.name)} style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: '#E9F7EF', alignItems: 'center', justifyContent: 'center', marginRight: 8 }}>
                          <Ionicons name="call" size={15} color="#1B7F5A" />
                        </TouchableOpacity>
                      ) : null}
                      <TouchableOpacity onPress={() => removeOpt(o)} style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: '#FDECEA', alignItems: 'center', justifyContent: 'center' }}>
                        <Ionicons name="trash-outline" size={15} color="#C0392B" />
                      </TouchableOpacity>
                      <View style={{ flex: 1 }} />
                      {on ? null : (
                        <TouchableOpacity onPress={() => choose(o)} style={{ backgroundColor: PURPLE, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8 }}>
                          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>Finalise this</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                );
              })}
            <TouchableOpacity onPress={() => { setD({ name: an.name, word }); setSheet('rename'); }} style={{ alignSelf: 'center', marginTop: 4 }}>
              <Text style={{ color: PURPLE, fontWeight: '700', fontSize: 13 }}>Rename analysis · change "{word}s"</Text>
            </TouchableOpacity>
          </>
        ) : null}

        {tab === 'groups' ? (
          <>
            {hasRating && opts.length ? (
              <View style={[{ backgroundColor: '#fff', borderRadius: 20, padding: 14, marginBottom: 14 }, shadow]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                  <Text style={{ flex: 1, fontWeight: '800', color: colors.text }}>Rating score</Text>
                  <Pill text="higher is better" color={PURPLE} />
                </View>
                {res.rows.map((r) => (
                  <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
                    <Text style={{ width: 80, fontSize: 12, fontWeight: '700', color: colors.text }} numberOfLines={1}>
                      {r.name}
                    </Text>
                    <View style={{ flex: 1, height: 10, borderRadius: 5, backgroundColor: '#EEF1EF', overflow: 'hidden' }}>
                      <View style={{ width: `${r.score}%`, height: 10, backgroundColor: PURPLE }} />
                    </View>
                    <Text style={{ width: 30, textAlign: 'right', fontSize: 12, fontWeight: '800', color: colors.text }}>{r.score}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            <Text style={{ fontSize: 12, color: colors.muted, marginBottom: 10 }}>Groups of factors to rate every {word.toLowerCase()} on (e.g. Labour, Raw material). Open one to set its factors and fill in the values.</Text>
            {groups.map((g) => {
              const j = res.subs.findIndex((x) => x.id === g.id);
              const lead = j >= 0 ? [...res.rows].sort((x, y) => y.bySub[j] - x.bySub[j])[0] : null;
              return (
                <TouchableOpacity key={g.id} onPress={() => navigation.navigate('FactorGroup', { eventId, actId, subId, groupId: g.id })} onLongPress={() => delGroup(g)} activeOpacity={0.85} style={[{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 20, padding: 14, marginBottom: 10 }, shadow]}>
                  <View style={{ width: 44, height: 44, borderRadius: 15, backgroundColor: g.color || PURPLE, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
                    <Ionicons name={g.icon || 'analytics'} size={21} color="#fff" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>{g.name}</Text>
                    <Text style={{ fontSize: 12, color: colors.muted }} numberOfLines={1}>
                      {(g.factors || []).length} factors{lead && lead.bySub[j] > 0 ? ` · leading: ${lead.name} (${lead.bySub[j]})` : ''}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color="#B5BDB9" />
                </TouchableOpacity>
              );
            })}
            {groups.length ? <Text style={{ fontSize: 11, color: colors.muted, marginBottom: 8 }}>Long-press a group to remove it.</Text> : null}
            <TouchableOpacity onPress={() => { setD({ name: '' }); setSheet('group'); }} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderStyle: 'dashed', borderColor: PURPLE, borderRadius: 16, paddingVertical: 13 }}>
              <Ionicons name="add" size={18} color={PURPLE} />
              <Text style={{ color: PURPLE, fontWeight: '800', marginLeft: 6 }}>Add rating group</Text>
            </TouchableOpacity>
          </>
        ) : null}

        {tab === 'cost' ? (
          <>
            <View style={[{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 18, padding: 12, marginBottom: 12 }, shadow]}>
              <Ionicons name="calendar-outline" size={18} color="#C0392B" />
              <Text style={{ flex: 1, marginLeft: 8, color: colors.text }}>Compare over</Text>
              {[12, 24, 36, 60].map((m) => (
                <TouchableOpacity key={m} onPress={() => write({ months: m }, false)} style={{ paddingHorizontal: 9, paddingVertical: 6, borderRadius: 10, marginLeft: 4, backgroundColor: months === m ? '#C0392B' : '#F0F2F1' }}>
                  <Text style={{ fontSize: 12, fontWeight: '800', color: months === m ? '#fff' : colors.text }}>{m} mo</Text>
                </TouchableOpacity>
              ))}
            </View>
            {opts.length && ct.items.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
                {ct.rows.map((r) => {
                  const cheap = hasCost && ct.ranked[0] && ct.ranked[0].id === r.id;
                  return (
                    <View key={r.id} style={[{ width: opts.length > 2 ? '32%' : '49%', backgroundColor: '#fff', borderRadius: 18, padding: 10, marginBottom: 8, borderWidth: 2, borderColor: cheap ? '#1B7F5A' : 'transparent' }, shadow]}>
                      <Text style={{ fontSize: 12, fontWeight: '800', color: colors.text }} numberOfLines={1}>
                        {r.name}
                      </Text>
                      <Text style={{ fontSize: 17, fontWeight: '800', color: cheap ? '#1B7F5A' : colors.text, marginTop: 2 }}>{lakh(r.total)}</Text>
                      <Text style={{ fontSize: 10, color: colors.muted }} numberOfLines={2}>
                        {lakh(r.once)} + {lakh(r.perMonth)}/mo
                      </Text>
                      {cheap ? <Pill text="Cheapest" color="#1B7F5A" /> : hasCost && r.total ? <Text style={{ fontSize: 10, fontWeight: '800', color: '#C0392B' }}>+{lakh(r.compare - ct.min)}</Text> : null}
                      {r.missing ? <Text style={{ fontSize: 10, color: '#C0392B', marginTop: 2 }}>{r.missing} not entered</Text> : null}
                    </View>
                  );
                })}
              </View>
            ) : null}
            {ct.partial ? <Text style={{ fontSize: 11, color: '#C0392B', marginBottom: 8 }}>Some costs are not entered yet, so "cheapest" compares only the {ct.commonCount} cost{ct.commonCount === 1 ? '' : 's'} entered for every {word.toLowerCase()}.</Text> : null}
            {ct.items.length && opts.length ? <Button title="Comparison table" variant="outline" icon="grid-outline" onPress={() => navigation.navigate('CostCompare', { eventId, actId, subId })} style={{ marginBottom: 12 }} /> : null}
            <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text, marginBottom: 8 }}>Cost groups</Text>
            {costGroups.length ? null : <Empty icon="calculator-outline" text={`Add the costs to compare (setup, rent, labour, transport…) and enter them for every ${word.toLowerCase()}.`} />}
            {costGroups.map((g) => {
              const n = (g.items || []).length;
              return (
                <TouchableOpacity key={g.id} onPress={() => navigation.navigate('CostGroup', { eventId, actId, subId, groupId: g.id })} onLongPress={() => delCostGroup(g)} activeOpacity={0.85} style={[{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 20, padding: 14, marginBottom: 10 }, shadow]}>
                  <View style={{ width: 44, height: 44, borderRadius: 15, backgroundColor: g.color || '#C0392B', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
                    <Ionicons name={g.icon || 'cash'} size={21} color="#fff" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>{g.name}</Text>
                    <Text style={{ fontSize: 12, color: colors.muted }}>
                      {n} cost item{n === 1 ? '' : 's'}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color="#B5BDB9" />
                </TouchableOpacity>
              );
            })}
            {costGroups.length ? <Text style={{ fontSize: 11, color: colors.muted, marginBottom: 8 }}>Long-press a cost group to remove it.</Text> : null}
            <TouchableOpacity onPress={() => { setD({ name: '' }); setSheet('costgroup'); }} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#C0392B', borderRadius: 16, paddingVertical: 13 }}>
              <Ionicons name="add" size={18} color="#C0392B" />
              <Text style={{ color: '#C0392B', fontWeight: '800', marginLeft: 6 }}>Add cost group</Text>
            </TouchableOpacity>
          </>
        ) : null}

        {tab === 'result' ? (
          !opts.length || (!hasRating && !hasCost) ? (
            <Empty icon="trophy-outline" text={`Add ${word.toLowerCase()}s, then a rating group or cost group, to see the result.`} />
          ) : (
            <>
              <View style={{ flexDirection: 'row', marginBottom: 12 }}>
                {hasRating ? (
                  <View style={[{ flex: 1, backgroundColor: '#fff', borderRadius: 18, padding: 12, marginRight: hasCost ? 8 : 0 }, shadow]}>
                    <Text style={{ fontSize: 12, fontWeight: '800', color: PURPLE, marginBottom: 4 }}>⭐ Rating</Text>
                    {res.ranked.map((r, k) => (
                      <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderTopWidth: k ? 1 : 0, borderTopColor: '#EEF1EF' }}>
                        <Text style={{ width: 18, fontWeight: '800', color: k === 0 ? '#F5B700' : colors.muted }}>{k + 1}</Text>
                        <Text style={{ flex: 1, fontWeight: '700', color: colors.text }} numberOfLines={1}>
                          {r.name}
                        </Text>
                        <Text style={{ fontWeight: '800', color: k === 0 ? PURPLE : colors.text }}>{r.score}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
                {hasCost ? (
                  <View style={[{ flex: 1, backgroundColor: '#fff', borderRadius: 18, padding: 12 }, shadow]}>
                    <Text style={{ fontSize: 12, fontWeight: '800', color: '#C0392B', marginBottom: 4 }}>₹ Cost · {months} mo{ct.partial ? ` · ${ct.commonCount} common` : ''}</Text>
                    {ct.ranked.map((r, k) => (
                      <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderTopWidth: k ? 1 : 0, borderTopColor: '#EEF1EF' }}>
                        <Text style={{ width: 18, fontWeight: '800', color: k === 0 ? '#F5B700' : colors.muted }}>{k + 1}</Text>
                        <Text style={{ flex: 1, fontWeight: '700', color: colors.text }} numberOfLines={1}>
                          {r.name}
                        </Text>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={{ fontWeight: '800', color: k === 0 ? '#1B7F5A' : colors.text }}>{lakh(ct.partial ? r.compare : r.total)}</Text>
                          {k ? <Text style={{ fontSize: 9, color: '#C0392B' }}>+{ct.min ? Math.round(((r.compare - ct.min) / ct.min) * 100) : 0}%</Text> : null}
                        </View>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
              <View style={[{ backgroundColor: '#fff', borderRadius: 20, padding: 14, marginBottom: 12, borderWidth: 2, borderColor: '#1B7F5A' }, shadow]}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text style={{ flex: 1, fontSize: 14, fontWeight: '800', color: colors.text }}>{hasRating && hasCost ? 'Combined recommendation' : 'Recommendation'}</Text>
                  <Ionicons name="trophy" size={20} color="#F5B700" />
                </View>
                {hasRating && hasCost ? (
                  <>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
                      <Text style={{ fontSize: 11, fontWeight: '800', color: PURPLE }}>Rating {wRating}%</Text>
                      <Text style={{ fontSize: 11, fontWeight: '800', color: '#C0392B' }}>Cost {100 - wRating}%</Text>
                    </View>
                    <View style={{ flexDirection: 'row', marginTop: 6, borderRadius: 6, overflow: 'hidden' }}>
                      {[0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((w) => (
                        <TouchableOpacity key={w} onPress={() => write({ ratingWeight: w }, false)} style={{ flex: 1, height: 22, backgroundColor: w <= wRating ? PURPLE : '#C0392B', opacity: w === wRating ? 1 : 0.55, alignItems: 'center', justifyContent: 'center' }}>
                          {w === wRating ? <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: '#fff' }} /> : null}
                        </TouchableOpacity>
                      ))}
                    </View>
                    <Text style={{ fontSize: 10, color: colors.muted, marginTop: 4 }}>Tap the bar to change how much rating counts against cost. Cheapest = 100 cost points.</Text>
                  </>
                ) : null}
                {combined.map((c, k) => (
                  <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
                    <Text style={{ width: 80, fontSize: 12, fontWeight: '800', color: colors.text }} numberOfLines={1}>
                      {c.name}
                    </Text>
                    <View style={{ flex: 1, height: 10, borderRadius: 5, backgroundColor: '#EEF1EF', overflow: 'hidden' }}>
                      <View style={{ width: `${c.score}%`, height: 10, backgroundColor: k === 0 ? '#1B7F5A' : '#7FB89F' }} />
                    </View>
                    <Text style={{ width: 30, textAlign: 'right', fontSize: 12, fontWeight: '800', color: colors.text }}>{c.score}</Text>
                  </View>
                ))}
                {combined[0] ? <Text style={{ fontSize: 12, color: colors.text, marginTop: 10 }}>{combined[0].name} — {why(opts.find((o) => o.id === combined[0].id))}</Text> : null}
              </View>
              <Text style={{ fontSize: 11, color: colors.muted, marginBottom: 12 }}>Rating: each group weighted by its importance; empty values count as zero. Cost: one-time + monthly × {months} + yearly × {(months / 12).toFixed(months % 12 ? 1 : 0)}; costs not entered are left out, so fill them all for a fair result.</Text>
              {combined[0] && combined[0].id !== an.chosenId ? (
                <Button title={`Finalise ${combined[0].name}`} icon="trophy-outline" loading={busy} onPress={() => choose(opts.find((o) => o.id === combined[0].id), why(opts.find((o) => o.id === combined[0].id)))} />
              ) : null}
            </>
          )
        ) : null}
        <View style={{ height: 40 }} />
      </Screen>

      <Sheet visible={sheet === 'option'} onClose={() => setSheet(null)} title={opts.some((x) => x.id === d.id) ? `Edit ${word.toLowerCase()}` : `New ${word.toLowerCase()}`} footer={<Button title="Save" loading={busy} disabled={!(d.name || '').trim()} onPress={saveOpt} />}>
        <Input label="Name" value={d.name} onChangeText={(v) => setD({ ...d, name: v })} placeholder={word === 'Location' ? 'e.g. Plot near Baner' : 'e.g. Shree Traders'} />
        <Input label="Price / rent (₹)" value={d.price} onChangeText={(v) => setD({ ...d, price: v })} keyboardType="decimal-pad" />
        <View style={{ flexDirection: 'row' }}>
          <View style={{ flex: 1, marginRight: 8 }}>
            <Input label="Contact person" value={d.contact} onChangeText={(v) => setD({ ...d, contact: v })} />
          </View>
          <View style={{ flex: 1 }}>
            <Input label="Phone" value={d.phone} onChangeText={(v) => setD({ ...d, phone: v })} keyboardType="phone-pad" />
          </View>
        </View>
        <Text style={{ fontSize: 13, color: colors.muted, marginBottom: 6 }}>Your rating</Text>
        <View style={{ marginBottom: 12 }}>
          <Stars value={d.rating} size={28} onChange={(v) => setD({ ...d, rating: v })} />
        </View>
        <PointList label="Pros" color="#1B7F5A" items={d.pros} onChange={(v) => setD({ ...d, pros: v })} placeholder="e.g. Near the highway" />
        <PointList label="Cons" color="#C0392B" items={d.cons} onChange={(v) => setD({ ...d, cons: v })} placeholder="e.g. No water connection" />
        <Input label="Notes" value={d.note} onChangeText={(v) => setD({ ...d, note: v })} multiline />
      </Sheet>

      <Sheet visible={sheet === 'group'} onClose={() => setSheet(null)} title="Add rating group" footer={<Button title="Add" disabled={!(d.name || '').trim()} onPress={() => addGroup({ name: d.name.trim() })} />}>
        <Text style={{ fontSize: 12, color: colors.muted, marginBottom: 8 }}>Ready-made groups come with the usual factors. You can change them.</Text>
        {SUB_TEMPLATES.filter((t) => !groups.some((x) => x.name === t.name)).map((t) => (
          <TouchableOpacity key={t.name} onPress={() => addGroup(t)} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderTopWidth: 1, borderTopColor: '#EEF1EF' }}>
            <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: t.color, alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
              <Ionicons name={t.icon} size={17} color="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', color: colors.text }}>{t.name}</Text>
              <Text style={{ fontSize: 11, color: colors.muted }} numberOfLines={1}>
                {t.factors.map((x) => x.name).join(' · ')}
              </Text>
            </View>
            <Ionicons name="add-circle" size={22} color={PURPLE} />
          </TouchableOpacity>
        ))}
        <Input label="Or your own" value={d.name} onChangeText={(v) => setD({ ...d, name: v })} placeholder="e.g. Market demand" style={{ marginTop: 6 }} />
      </Sheet>

      <Sheet visible={sheet === 'costgroup'} onClose={() => setSheet(null)} title="Add cost group" footer={<Button title="Add" disabled={!(d.name || '').trim()} onPress={() => addCostGroup({ name: d.name.trim() })} />}>
        <Text style={{ fontSize: 12, color: colors.muted, marginBottom: 8 }}>Ready-made groups come with the usual costs. You can change them.</Text>
        {COST_TEMPLATES.filter((t) => !costGroups.some((x) => x.name === t.name)).map((t) => (
          <TouchableOpacity key={t.name} onPress={() => addCostGroup(t)} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderTopWidth: 1, borderTopColor: '#EEF1EF' }}>
            <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: t.color, alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
              <Ionicons name={t.icon} size={17} color="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', color: colors.text }}>{t.name}</Text>
              <Text style={{ fontSize: 11, color: colors.muted }} numberOfLines={1}>
                {t.items.map((x) => x.name).join(' · ')}
              </Text>
            </View>
            <Ionicons name="add-circle" size={22} color="#C0392B" />
          </TouchableOpacity>
        ))}
        <Input label="Or your own" value={d.name} onChangeText={(v) => setD({ ...d, name: v })} placeholder="e.g. Marketing" style={{ marginTop: 6 }} />
      </Sheet>

      <Sheet visible={sheet === 'rename'} onClose={() => setSheet(null)} title="Analysis" footer={<Button title="Save" disabled={!(d.name || '').trim()} onPress={() => write({ name: d.name.trim(), optionWord: d.word })} />}>
        <Input label="Name" value={d.name} onChangeText={(v) => setD({ ...d, name: v })} />
        <Text style={{ fontSize: 13, color: colors.muted, marginBottom: 6 }}>You are comparing</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {WORDS.map((w) => (
            <TouchableOpacity key={w} onPress={() => setD({ ...d, word: w })} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, marginRight: 6, marginBottom: 6, backgroundColor: d.word === w ? PURPLE : '#F0F2F1' }}>
              <Text style={{ fontWeight: '700', color: d.word === w ? '#fff' : colors.text }}>{w}s</Text>
            </TouchableOpacity>
          ))}
        </View>
      </Sheet>

      <Sheet visible={sheet === 'compare'} onClose={() => setSheet(null)} title="Compare" footer={<Button title={`Finalise ${(opts.find((o) => o.id === pick) || {}).name || ''}`} loading={busy} disabled={!pick} onPress={() => choose(opts.find((o) => o.id === pick), reason.trim())} />}>
        <Text style={{ fontSize: 12, color: colors.muted, marginBottom: 8 }}>Best in each row is green. Tap a name to pick it.</Text>
        <View style={{ flexDirection: 'row', paddingBottom: 8 }}>
          <View style={{ width: 70 }} />
          {opts.map((o) => (
            <TouchableOpacity key={o.id} onPress={() => setPick(o.id)} style={{ flex: 1, alignItems: 'center', paddingHorizontal: 2 }}>
              <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: PURPLE, backgroundColor: pick === o.id ? PURPLE : '#fff', alignItems: 'center', justifyContent: 'center', marginBottom: 4 }}>
                {pick === o.id ? <Ionicons name="checkmark" size={13} color="#fff" /> : null}
              </View>
              <Text style={{ fontSize: 12, fontWeight: '800', color: colors.text, textAlign: 'center' }} numberOfLines={2}>
                {o.name}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        {rows.map(([l, vals, b]) => (
          <View key={l} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderTopWidth: 1, borderTopColor: '#EEF1EF' }}>
            <Text style={{ width: 70, fontSize: 12, color: colors.muted }}>{l}</Text>
            {vals.map((v, i) => (
              <Text key={i} style={{ flex: 1, textAlign: 'center', fontSize: 13, fontWeight: i === b ? '800' : '600', color: i === b ? '#1B7F5A' : colors.text }}>
                {v}
              </Text>
            ))}
          </View>
        ))}
        <Input label="Why this one? (goes in the report)" value={reason} onChangeText={setReason} multiline style={{ marginTop: 12 }} />
      </Sheet>
    </View>
  );
}
