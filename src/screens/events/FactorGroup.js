import React, { useState } from 'react';
import { View, TouchableOpacity, Alert, ScrollView } from 'react-native';
import { Text, TextInput } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { usePlan } from '../../hooks';
import { updatePlanItem, newId } from '../../services/plan';
import { Screen, Input, Button, Empty, Loader } from '../../components/ui';
import Sheet from '../../components/Sheet';
import { colors } from '../../theme';
import { FACTOR_KINDS, factorScores, bestIndex, subScores, showValue } from '../../utils/analysis';
import { PURPLE, shadow, Stars } from './planShared';

const blankFactor = () => ({ id: newId(), name: '', kind: 'rating', better: 'high', unit: '', weight: 3 });
const kindLabel = (k) => (FACTOR_KINDS.find((x) => x.key === k) || {}).label || k;

// One factor group inside an analysis (e.g. Labour): its factors, a value per location, and the compare result
export default function FactorGroup({ navigation, route }) {
  const { profile } = useAuth();
  const { eventId, actId, subId, groupId } = route.params;
  const plan = usePlan(eventId);
  const [tab, setTab] = useState(route.params.tab || 'Factors');
  const [fac, setFac] = useState(null);
  const [loc, setLoc] = useState(null);
  const [draft, setDraft] = useState({}); // number / text being typed
  const a = plan && plan.find((p) => p.id === actId);
  const an = a && (a.subs || []).find((s) => s.id === subId);
  const sub = an && (an.groups || []).find((g) => g.id === groupId);
  React.useEffect(() => {
    if (sub) navigation.setOptions({ title: sub.name });
  }, [sub?.name]);
  if (!plan) return <Loader />;
  if (!a || !sub) return <Empty text="This part was deleted." />;

  const word = an.optionWord || 'Option';
  const opts = an.options || [];
  const values = (a.values || {})[subId] || {};
  const facs = sub.factors || [];
  const cur = loc && opts.some((o) => o.id === loc) ? loc : opts[0] && opts[0].id;
  const write = (patch) => updatePlanItem(eventId, actId, profile, patch).catch((e) => Alert.alert('Could not save', e.message));
  const writeSub = (p) => write({ subs: (a.subs || []).map((s) => (s.id === subId ? { ...s, groups: (s.groups || []).map((g) => (g.id === groupId ? { ...g, ...p } : g)) } : s)) });
  const setVal = (oid, fid, v) => write({ [`values.${subId}.${oid}.${fid}`]: v });
  const saveFactor = () => {
    const x = { ...fac, name: fac.name.trim() };
    writeSub({ factors: facs.some((y) => y.id === x.id) ? facs.map((y) => (y.id === x.id ? x : y)) : [...facs, x] });
    setFac(null);
  };
  const delFactor = (x) =>
    Alert.alert(`Remove "${x.name}"?`, 'Values filled in for it are ignored.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => { writeSub({ factors: facs.filter((y) => y.id !== x.id) }); setFac(null); } },
    ]);
  const scores = subScores(sub, opts, values);

  const tabs = (
    <View style={{ flexDirection: 'row', backgroundColor: '#E9EEEB', borderRadius: 16, padding: 4, marginBottom: 14 }}>
      {['Factors', 'Fill in', 'Compare'].map((t) => (
        <TouchableOpacity key={t} onPress={() => setTab(t)} style={{ flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 12, backgroundColor: tab === t ? sub.color || PURPLE : 'transparent' }}>
          <Text style={{ fontWeight: '800', color: tab === t ? '#fff' : colors.muted }}>{t}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );

  // ---------- factors ----------
  const factorsView = () => (
    <>
      <View style={[{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 18, padding: 14, marginBottom: 12 }, shadow]}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '800', color: colors.text }}>Importance of {sub.name.toLowerCase()}</Text>
          <Text style={{ fontSize: 11, color: colors.muted }}>How much it counts in the overall result</Text>
        </View>
        <Stars value={Number(sub.weight) || 3} size={22} onChange={(v) => writeSub({ weight: v || 1 })} />
      </View>
      {facs.length ? null : <Empty icon="options-outline" text="No factors yet. Add what to check, e.g. Daily wage, Labour available." />}
      {facs.map((x) => (
        <TouchableOpacity key={x.id} onPress={() => setFac({ ...x })} activeOpacity={0.85} style={[{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 18, padding: 14, marginBottom: 8 }, shadow]}>
          <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: (sub.color || PURPLE) + '18', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
            <Ionicons name={(FACTOR_KINDS.find((k) => k.key === x.kind) || {}).icon || 'options-outline'} size={17} color={sub.color || PURPLE} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '800', color: colors.text }}>{x.name}</Text>
            <Text style={{ fontSize: 11, color: colors.muted }}>
              {kindLabel(x.kind)}
              {x.unit ? ` · ${x.unit}` : ''}
              {x.kind === 'text' ? '' : ` · ${x.better === 'low' ? 'lower is better' : 'higher is better'}`}
            </Text>
          </View>
          {x.kind === 'text' ? null : <Stars value={Number(x.weight) || 3} size={11} />}
        </TouchableOpacity>
      ))}
    </>
  );

  // ---------- fill in: one location at a time ----------
  const fillView = () => {
    if (!opts.length) return <Empty icon="location-outline" text={`Add ${word.toLowerCase()}s first (the ${word}s tab of the analysis).`} />;
    if (!facs.length) return <Empty icon="options-outline" text="Add factors first." />;
    const v = values[cur] || {};
    const sc = scores.find((s) => s.id === cur) || {};
    return (
      <>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginBottom: 12 }}>
          {opts.map((o) => {
            const s = scores.find((x) => x.id === o.id) || {};
            const on = o.id === cur;
            return (
              <TouchableOpacity key={o.id} onPress={() => { setLoc(o.id); setDraft({}); }} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, marginRight: 6, backgroundColor: on ? sub.color || PURPLE : '#fff' }}>
                <Text style={{ fontWeight: '800', fontSize: 13, color: on ? '#fff' : colors.text }}>{o.name}</Text>
                <Text style={{ fontSize: 10, color: on ? 'rgba(255,255,255,0.85)' : colors.muted }}>
                  {s.filled}/{s.total} filled
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
        {facs.map((x) => {
          const val = v[x.id];
          const key = cur + x.id;
          return (
            <View key={x.id} style={[{ backgroundColor: '#fff', borderRadius: 18, padding: 14, marginBottom: 8 }, shadow]}>
              <Text style={{ fontWeight: '800', color: colors.text }}>{x.name}</Text>
              <Text style={{ fontSize: 11, color: colors.muted, marginBottom: 8 }}>{x.kind === 'text' ? 'Note' : x.better === 'low' ? 'Lower is better' : 'Higher is better'}</Text>
              {x.kind === 'rating' ? (
                <Stars value={Number(val) || 0} size={28} onChange={(n) => setVal(cur, x.id, n || null)} />
              ) : x.kind === 'yesno' ? (
                <View style={{ flexDirection: 'row' }}>
                  {[
                    ['yes', 'Yes'],
                    ['no', 'No'],
                  ].map(([k, l]) => (
                    <TouchableOpacity key={k} onPress={() => setVal(cur, x.id, val === k ? null : k)} style={{ paddingHorizontal: 20, paddingVertical: 9, borderRadius: 12, marginRight: 8, backgroundColor: val === k ? (k === 'yes' ? '#1B7F5A' : '#C0392B') : '#F0F2F1' }}>
                      <Text style={{ fontWeight: '800', color: val === k ? '#fff' : colors.text }}>{l}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : (
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <TextInput
                    value={draft[key] !== undefined ? draft[key] : val == null ? '' : String(val)}
                    onChangeText={(t) => setDraft((d) => ({ ...d, [key]: x.kind === 'number' ? t.replace(/[^0-9.]/g, '') : t }))}
                    onEndEditing={() => {
                      if (draft[key] === undefined) return;
                      const t = draft[key].trim();
                      setVal(cur, x.id, t === '' ? null : x.kind === 'number' ? Number(t) : t);
                    }}
                    keyboardType={x.kind === 'number' ? 'decimal-pad' : 'default'}
                    multiline={x.kind === 'text'}
                    placeholder={x.kind === 'number' ? 'Enter number' : 'Write a note'}
                    placeholderTextColor="#9AA39E"
                    style={{ flex: 1, borderWidth: 1, borderColor: '#DDE4E0', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, color: colors.text, fontSize: 15 }}
                  />
                  {x.unit ? <Text style={{ marginLeft: 8, color: colors.muted }}>{x.unit}</Text> : null}
                </View>
              )}
            </View>
          );
        })}
        <Text style={{ fontSize: 11, color: colors.muted, textAlign: 'center', marginTop: 4 }}>Saved as you go · {sc.filled}/{sc.total} filled for this {word.toLowerCase()}</Text>
      </>
    );
  };

  // ---------- compare ----------
  const compareView = () => {
    if (!opts.length || !facs.length) return <Empty icon="git-compare-outline" text={`Add ${word.toLowerCase()}s and factors, then fill in the values.`} />;
    const colW = 104;
    const top = Math.max(...scores.map((s) => s.score));
    return (
      <>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={[{ backgroundColor: '#fff', borderRadius: 18, padding: 12 }, shadow]}>
            <View style={{ flexDirection: 'row', paddingBottom: 8 }}>
              <View style={{ width: 130 }} />
              {opts.map((o) => (
                <Text key={o.id} style={{ width: colW, textAlign: 'center', fontWeight: '800', color: colors.text, fontSize: 12 }} numberOfLines={2}>
                  {o.name}
                </Text>
              ))}
            </View>
            {facs.map((x) => {
              const b = bestIndex(x, opts, values);
              return (
                <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 9, borderTopWidth: 1, borderTopColor: '#EEF1EF' }}>
                  <Text style={{ width: 130, fontSize: 12, color: colors.muted }} numberOfLines={2}>
                    {x.name}
                  </Text>
                  {opts.map((o, i) => (
                    <Text key={o.id} style={{ width: colW, textAlign: 'center', fontSize: 12, fontWeight: i === b ? '800' : '600', color: i === b ? '#1B7F5A' : colors.text }} numberOfLines={2}>
                      {showValue(x, (values[o.id] || {})[x.id])}
                      {i === b ? ' ✓' : ''}
                    </Text>
                  ))}
                </View>
              );
            })}
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderTopWidth: 2, borderTopColor: sub.color || PURPLE }}>
              <Text style={{ width: 130, fontWeight: '800', color: colors.text }}>Score / 100</Text>
              {scores.map((s) => (
                <Text key={s.id} style={{ width: colW, textAlign: 'center', fontSize: 16, fontWeight: '800', color: s.score === top && top > 0 ? '#1B7F5A' : colors.text }}>
                  {s.score}
                </Text>
              ))}
            </View>
          </View>
        </ScrollView>
        <Text style={{ fontSize: 11, color: colors.muted, marginTop: 10 }}>
          Each factor gives the best {word.toLowerCase()} full marks; more important factors (more stars) count more. Empty values count as zero.
        </Text>
      </>
    );
  };

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        {tabs}
        {tab === 'Factors' ? factorsView() : tab === 'Fill in' ? fillView() : compareView()}
        <View style={{ height: 80 }} />
      </Screen>
      {tab === 'Factors' ? (
        <TouchableOpacity onPress={() => setFac(blankFactor())} activeOpacity={0.85} style={{ position: 'absolute', right: 20, bottom: 28, flexDirection: 'row', alignItems: 'center', backgroundColor: sub.color || PURPLE, borderRadius: 24, paddingHorizontal: 18, paddingVertical: 13, elevation: 6 }}>
          <Ionicons name="add" size={20} color="#fff" />
          <Text style={{ color: '#fff', fontWeight: '800', marginLeft: 6 }}>Factor</Text>
        </TouchableOpacity>
      ) : null}

      <Sheet
        visible={!!fac}
        onClose={() => setFac(null)}
        title={fac && facs.some((y) => y.id === fac.id) ? 'Edit factor' : 'New factor'}
        footer={
          <View style={{ flexDirection: 'row' }}>
            {fac && facs.some((y) => y.id === fac.id) ? <Button title="Remove" variant="danger" onPress={() => delFactor(fac)} style={{ flex: 1, marginRight: 8 }} /> : null}
            <Button title="Save factor" disabled={!fac || !fac.name.trim()} onPress={saveFactor} style={{ flex: 2 }} />
          </View>
        }
      >
        {fac ? (
          <>
            <Input label="Factor" value={fac.name} onChangeText={(v) => setFac({ ...fac, name: v })} placeholder="e.g. Daily wage" />
            <Text style={{ fontSize: 13, color: colors.muted, marginBottom: 6 }}>How is it measured?</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 }}>
              {FACTOR_KINDS.map((k) => (
                <TouchableOpacity key={k.key} onPress={() => setFac({ ...fac, kind: k.key })} style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 11, paddingVertical: 8, borderRadius: 12, marginRight: 6, marginBottom: 6, backgroundColor: fac.kind === k.key ? PURPLE : '#F0F2F1' }}>
                  <Ionicons name={k.icon} size={14} color={fac.kind === k.key ? '#fff' : colors.text} />
                  <Text style={{ marginLeft: 5, fontWeight: '700', fontSize: 12, color: fac.kind === k.key ? '#fff' : colors.text }}>{k.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {fac.kind === 'number' ? <Input label="Unit (optional)" value={fac.unit} onChangeText={(v) => setFac({ ...fac, unit: v })} placeholder="e.g. ₹/day, km, hrs" /> : null}
            {fac.kind === 'text' ? null : (
              <>
                <Text style={{ fontSize: 13, color: colors.muted, marginBottom: 6 }}>Which is better?</Text>
                <View style={{ flexDirection: 'row', marginBottom: 12 }}>
                  {[
                    ['high', fac.kind === 'yesno' ? 'Yes is better' : 'Higher is better', 'trending-up'],
                    ['low', fac.kind === 'yesno' ? 'No is better' : 'Lower is better', 'trending-down'],
                  ].map(([k, l, i]) => (
                    <TouchableOpacity key={k} onPress={() => setFac({ ...fac, better: k })} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 10, borderRadius: 12, marginRight: k === 'high' ? 8 : 0, backgroundColor: fac.better === k ? '#1B7F5A' : '#F0F2F1' }}>
                      <Ionicons name={i} size={15} color={fac.better === k ? '#fff' : colors.text} />
                      <Text style={{ marginLeft: 6, fontWeight: '700', fontSize: 12, color: fac.better === k ? '#fff' : colors.text }}>{l}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Text style={{ fontSize: 13, color: colors.muted, marginBottom: 6 }}>Importance</Text>
                <View style={{ marginBottom: 12 }}>
                  <Stars value={Number(fac.weight) || 3} size={28} onChange={(v) => setFac({ ...fac, weight: v || 1 })} />
                </View>
              </>
            )}
          </>
        ) : null}
      </Sheet>
    </View>
  );
}
