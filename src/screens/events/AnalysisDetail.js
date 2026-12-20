import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Alert } from 'react-native';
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
    ...(res.subs.length ? [['Analysis', opts.map((o) => String((res.rows.find((r) => r.id === o.id) || {}).score || 0)), best(opts.map((o) => (res.rows.find((r) => r.id === o.id) || {}).score || null), false)]] : []),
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
            ['groups', 'Factors'],
            ['result', 'Result'],
          ].map(([k, l]) => (
            <TouchableOpacity key={k} onPress={() => setTab(k)} style={{ flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 12, backgroundColor: tab === k ? PURPLE : 'transparent' }}>
              <Text style={{ fontWeight: '800', color: tab === k ? '#fff' : colors.muted }}>{l}</Text>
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
            <Text style={{ fontSize: 12, color: colors.muted, marginBottom: 10 }}>Groups of factors to check for every {word.toLowerCase()} (e.g. Labour, Raw material). Open one to set its factors and fill in the values.</Text>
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
              <Text style={{ color: PURPLE, fontWeight: '800', marginLeft: 6 }}>Add factor group</Text>
            </TouchableOpacity>
          </>
        ) : null}

        {tab === 'result' ? (
          !opts.length || !res.subs.length ? (
            <Empty icon="trophy-outline" text={`Add ${word.toLowerCase()}s and at least one factor group to see the result.`} />
          ) : (
            <>
              {res.ranked.map((r, k) => (
                <View key={r.id} style={[{ backgroundColor: '#fff', borderRadius: 20, padding: 14, marginBottom: 10, borderWidth: 2, borderColor: k === 0 && r.score > 0 ? '#1B7F5A' : 'transparent' }, shadow]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: k === 0 ? '#F5B700' : '#EEF1EF', alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
                      {k === 0 ? <Ionicons name="trophy" size={16} color="#fff" /> : <Text style={{ fontWeight: '800', color: colors.muted }}>{k + 1}</Text>}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>{r.name}</Text>
                      <Text style={{ fontSize: 11, color: colors.muted }}>
                        {r.filled}/{r.total} factors filled{r.id === an.chosenId ? ' · finalised' : ''}
                      </Text>
                    </View>
                    <Text style={{ fontSize: 24, fontWeight: '800', color: k === 0 ? '#1B7F5A' : colors.text }}>{r.score}</Text>
                    <Text style={{ fontSize: 11, color: colors.muted, marginLeft: 2 }}>/100</Text>
                  </View>
                  {res.subs.map((g, j) => (
                    <View key={g.id} style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
                      <Text style={{ width: 110, fontSize: 11, color: colors.muted }} numberOfLines={1}>
                        {g.name}
                      </Text>
                      <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: '#EEF1EF', overflow: 'hidden' }}>
                        <View style={{ width: `${r.bySub[j]}%`, height: 8, borderRadius: 4, backgroundColor: g.color || PURPLE }} />
                      </View>
                      <Text style={{ width: 30, textAlign: 'right', fontSize: 11, fontWeight: '800', color: colors.text }}>{r.bySub[j]}</Text>
                    </View>
                  ))}
                </View>
              ))}
              <Text style={{ fontSize: 11, color: colors.muted, marginBottom: 12 }}>Overall = each group's score weighted by its importance. Empty values count as zero.</Text>
              {res.ranked[0] && res.ranked[0].score > 0 && res.ranked[0].id !== an.chosenId ? (
                <Button title={`Finalise ${res.ranked[0].name}`} icon="trophy-outline" loading={busy} onPress={() => choose(opts.find((o) => o.id === res.ranked[0].id), `Best analysis score: ${res.ranked[0].score}/100 (${res.subs.map((g, j) => g.name + ' ' + res.ranked[0].bySub[j]).join(', ')})`)} />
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

      <Sheet visible={sheet === 'group'} onClose={() => setSheet(null)} title="Add factor group" footer={<Button title="Add" disabled={!(d.name || '').trim()} onPress={() => addGroup({ name: d.name.trim() })} />}>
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
