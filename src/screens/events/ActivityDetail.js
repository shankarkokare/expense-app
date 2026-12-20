import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Alert, Linking } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useEvent, usePlan } from '../../hooks';
import { updatePlanItem, deletePlanItem, addPlanItem, newId } from '../../services/plan';
import { Screen, Input, Button, Empty, Loader } from '../../components/ui';
import Sheet from '../../components/Sheet';
import DateField from '../../components/DateField';
import Select from '../../components/Select';
import { colors } from '../../theme';
import { money, fmtDate, todayISO } from '../../utils/format';
import { voiceCall } from '../../utils/call';
import { PURPLE, STAGES, stageOf, shadow, Pill, Stars, PointList, ActivityParts, whenLabel } from './planShared';
import { SUB_TEMPLATES, overall } from '../../utils/analysis';

const WORDS = ['Location', 'Vendor', 'Machine', 'Option'];
const guessWord = (name) => (/locat|venue|place|site|land|hall/i.test(name || '') ? 'Location' : /machine|equip|generator/i.test(name || '') ? 'Machine' : 'Option');

const blankOpt = () => ({ id: newId(), name: '', price: '', contact: '', phone: '', rating: 0, pros: [], cons: [], note: '' });

// One activity (e.g. Venue, Machines): its options with pros & cons, compare side by side, choose one
export default function ActivityDetail({ navigation, route }) {
  const { profile } = useAuth();
  const { eventId, id } = route.params;
  const ev = useEvent(eventId);
  const plan = usePlan(eventId);
  const [sheet, setSheet] = useState(null); // 'option' | 'info' | 'compare'
  const [d, setD] = useState({});
  const [pick, setPick] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState(null); // opts | analysis | result | timeline | payments
  const [subName, setSubName] = useState('');
  const a = plan && plan.find((p) => p.id === id);
  React.useEffect(() => {
    if (a) navigation.setOptions({ title: a.name });
  }, [a?.name]);
  if (!plan || !ev) return <Loader />;
  if (!a) return <Empty text="This activity was deleted." />;

  const opts = a.options || [];
  const word = a.optionWord || guessWord(a.name);
  const subs = a.subs || [];
  const res = overall(subs, opts, a.values || {});
  const compareOn = a.compare !== false;
  const views = [...(compareOn ? [['opts', `${word}s`], ['analysis', 'Analysis'], ['result', 'Result']] : []), ...(a.useTimeline ? [['timeline', 'Timeline']] : []), ...(a.usePayments ? [['payments', 'Payments']] : [])];
  const cur = views.some((v) => v[0] === view) ? view : views[0] && views[0][0];
  const myTasks = plan.filter((p) => p.kind === 'task' && p.activityId === id).sort((x, y) => (x.date || '9').localeCompare(y.date || '9'));
  const myPays = plan.filter((p) => p.kind === 'payment' && p.activityId === id).sort((x, y) => (x.paid - y.paid) || (x.date || '9').localeCompare(y.date || '9'));
  const today = todayISO();
  const savePlan = async (fn) => {
    setBusy(true);
    try {
      await fn();
      setSheet(null);
    } catch (e) {
      Alert.alert('Could not save', e.message);
    } finally {
      setBusy(false);
    }
  };
  const addSub = (t) => {
    const sub = { id: newId(), name: t.name, icon: t.icon || 'analytics', color: t.color || PURPLE, weight: 3, factors: (t.factors || []).map((x) => ({ ...x, id: newId() })) };
    write({ subs: [...subs, sub], ...(a.status === 'todo' ? { status: 'comparing' } : {}) });
    setSheet(null);
    setSubName('');
    navigation.navigate('SubActivity', { eventId, actId: id, subId: sub.id });
  };  const write = async (patch, close = true) => {
    setBusy(true);
    try {
      await updatePlanItem(eventId, id, profile, patch);
      if (close) setSheet(null);
    } catch (e) {
      Alert.alert('Could not save', e.message);
    } finally {
      setBusy(false);
    }
  };
  const saveOpt = () => {
    const o = { ...d, name: d.name.trim(), price: Number(d.price) || 0 };
    const exists = opts.some((x) => x.id === o.id);
    write({ options: exists ? opts.map((x) => (x.id === o.id ? o : x)) : [...opts, o], ...(a.status === 'todo' ? { status: 'comparing' } : {}) });
  };
  const removeOpt = (o) =>
    Alert.alert(`Remove ${o.name}?`, '', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => write({ options: opts.filter((x) => x.id !== o.id), ...(a.chosenId === o.id ? { chosenId: null } : {}) }) },
    ]);
  const choose = (o, why = '') => write({ chosenId: o.id, status: a.status === 'done' ? 'done' : 'final', reason: why || a.reason || '' });
  const members = Object.entries(ev.memberNames || {}).map(([k, v]) => ({ key: k, label: v, icon: 'person-outline' }));
  const st = stageOf(a.status);

  // compare: best value in each row
  const best = (vals, low) => {
    const nums = vals.map((v) => (v == null ? null : Number(v)));
    const ok = nums.filter((v) => v != null && !isNaN(v) && v > 0);
    if (ok.length < 2) return -1;
    const t = low ? Math.min(...ok) : Math.max(...ok);
    return nums.indexOf(t);
  };
  const rows = [
    ['Price', opts.map((o) => (o.price ? money(o.price) : '—')), best(opts.map((o) => o.price || null), true)],
    ['Rating', opts.map((o) => '★'.repeat(o.rating || 0) || '—'), best(opts.map((o) => o.rating || null), false)],
    ['Pros', opts.map((o) => String((o.pros || []).length)), best(opts.map((o) => (o.pros || []).length || null), false)],
    ['Cons', opts.map((o) => String((o.cons || []).length)), best(opts.map((o) => (o.cons || []).length + 1), true)],
  ];

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
          <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: a.color || PURPLE, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
            <Ionicons name={a.icon || 'list'} size={23} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 19, fontWeight: '800', color: colors.text }}>{a.name}</Text>
            <Text style={{ fontSize: 12, color: colors.muted }}>
              {[a.ownerName ? 'Owner ' + a.ownerName : null, a.due ? 'decide by ' + fmtDate(a.due) : null, a.budget ? 'budget ' + money(a.budget) : null].filter(Boolean).join(' · ') || 'Tap Edit to add owner, date and budget'}
            </Text>
          </View>
          <TouchableOpacity onPress={() => { setD({ word, compare: compareOn, useTimeline: !!a.useTimeline, usePayments: !!a.usePayments, name: a.name, budget: a.budget ? String(a.budget) : '', due: a.due || '', owner: a.owner || null, note: a.note || '' }); setSheet('info'); }} hitSlop={8} style={{ padding: 6 }}>
            <Ionicons name="create-outline" size={20} color={PURPLE} />
          </TouchableOpacity>
        </View>

        {/* stage: tap to change */}
        <View style={{ flexDirection: 'row', marginBottom: 4 }}>
          {STAGES.map((s, i) => (
            <TouchableOpacity key={s.key} onPress={() => write({ status: s.key }, false)} style={{ flex: 1, height: 6, borderRadius: 3, marginRight: i < 3 ? 4 : 0, backgroundColor: STAGES.findIndex((x) => x.key === a.status) >= i ? st.color : '#EEF1EF' }} />
          ))}
        </View>
        <View style={{ flexDirection: 'row', marginBottom: 14 }}>
          {STAGES.map((s) => (
            <TouchableOpacity key={s.key} onPress={() => write({ status: s.key }, false)} style={{ flex: 1 }}>
              <Text style={{ fontSize: 10, textAlign: 'center', color: s.key === a.status ? s.color : colors.muted, fontWeight: s.key === a.status ? '800' : '400' }}>{s.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {a.note ? <Text style={{ color: colors.text, marginBottom: 12 }}>{a.note}</Text> : null}
        {a.reason ? (
          <View style={{ backgroundColor: '#EAF7F0', borderRadius: 14, padding: 12, marginBottom: 12 }}>
            <Text style={{ fontSize: 12, fontWeight: '800', color: '#14603F' }}>Why chosen</Text>
            <Text style={{ color: colors.text }}>{a.reason}</Text>
          </View>
        ) : null}

        {views.length > 1 ? (
          <View style={{ flexDirection: 'row', backgroundColor: '#E9EEEB', borderRadius: 16, padding: 4, marginBottom: 14 }}>
            {views.map(([k, l]) => (
              <TouchableOpacity key={k} onPress={() => setView(k)} style={{ flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 12, backgroundColor: cur === k ? PURPLE : 'transparent' }}>
                <Text style={{ fontWeight: '800', fontSize: 12, color: cur === k ? '#fff' : colors.muted }} numberOfLines={1}>
                  {l}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
        {!views.length ? <Empty icon="document-text-outline" text="A simple activity: use stages and notes. Tap ✏️ to turn on comparing options, a timeline or payments." /> : null}
        {cur === 'opts' ? (
          <>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
          <Text style={{ flex: 1, fontSize: 16, fontWeight: '800', color: colors.text }}>{word}s · {opts.length}</Text>
          {opts.length > 1 ? (
            <TouchableOpacity onPress={() => { setPick(a.chosenId || opts[0].id); setReason(a.reason || ''); setSheet('compare'); }} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#F2EEFC', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 7, marginRight: 6 }}>
              <Ionicons name="swap-vertical" size={14} color={PURPLE} />
              <Text style={{ color: PURPLE, fontWeight: '800', fontSize: 12, marginLeft: 4 }}>Compare</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity onPress={() => { setD(blankOpt()); setSheet('option'); }} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: PURPLE, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 7 }}>
            <Ionicons name="add" size={14} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12, marginLeft: 3 }}>{word}</Text>
          </TouchableOpacity>
        </View>
        {opts.length ? null : <Empty icon="albums-outline" text={`Add the ${word.toLowerCase()}s you are thinking about, with price, pros and cons. Then use Analysis to compare them factor by factor.`} />}
        {[...opts]
          .sort((x, y) => (y.id === a.chosenId) - (x.id === a.chosenId))
          .map((o) => {
            const chosen = o.id === a.chosenId;
            return (
              <View key={o.id} style={[{ backgroundColor: '#fff', borderRadius: 20, padding: 14, marginBottom: 12, borderWidth: 2, borderColor: chosen ? '#1B7F5A' : 'transparent' }, shadow]}>
                <TouchableOpacity activeOpacity={0.8} onPress={() => { setD({ ...blankOpt(), ...o, price: o.price ? String(o.price) : '' }); setSheet('option'); }} style={{ flexDirection: 'row' }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>{o.name}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 3 }}>
                      <Stars value={o.rating} size={13} />
                      {o.contact ? <Text style={{ fontSize: 11, color: colors.muted, marginLeft: 6 }} numberOfLines={1}>{o.contact}</Text> : null}
                    </View>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>{o.price ? money(o.price) : '—'}</Text>
                    {chosen ? <Pill text="✓ Final choice" color="#1B7F5A" /> : null}
                  </View>
                </TouchableOpacity>
                {(o.pros || []).length || (o.cons || []).length ? (
                  <View style={{ flexDirection: 'row', marginTop: 10 }}>
                    <View style={{ flex: 1, backgroundColor: '#F1FAF5', borderRadius: 12, padding: 8, marginRight: 8 }}>
                      {(o.pros || []).map((p, i) => (
                        <Text key={i} style={{ fontSize: 12, color: '#14603F', paddingVertical: 1 }}>✓ {p}</Text>
                      ))}
                      {(o.pros || []).length ? null : <Text style={{ fontSize: 11, color: colors.muted }}>No pros</Text>}
                    </View>
                    <View style={{ flex: 1, backgroundColor: '#FDF2F1', borderRadius: 12, padding: 8 }}>
                      {(o.cons || []).map((p, i) => (
                        <Text key={i} style={{ fontSize: 12, color: '#9B2C2C', paddingVertical: 1 }}>✕ {p}</Text>
                      ))}
                      {(o.cons || []).length ? null : <Text style={{ fontSize: 11, color: colors.muted }}>No cons</Text>}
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
                  {chosen ? null : (
                    <TouchableOpacity onPress={() => choose(o)} style={{ backgroundColor: PURPLE, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8 }}>
                      <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>Choose this</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            );
          })}
          </>
        ) : null}
        {cur === 'analysis' ? (
          <>
            <Text style={{ fontSize: 12, color: colors.muted, marginBottom: 10 }}>
              Break the decision into parts (e.g. Labour, Raw material). Each part has factors you fill in for every {word.toLowerCase()}.
            </Text>
            {subs.map((sb, i) => {
                            const sc = res.subs.findIndex((x) => x.id === sb.id);
              const leader = sc >= 0 ? [...res.rows].sort((x, y) => y.bySub[sc] - x.bySub[sc])[0] : null;
              return (
                <TouchableOpacity key={sb.id} onPress={() => navigation.navigate('SubActivity', { eventId, actId: id, subId: sb.id })} activeOpacity={0.85} style={[{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 20, padding: 14, marginBottom: 10 }, shadow]}>
                  <View style={{ width: 44, height: 44, borderRadius: 15, backgroundColor: sb.color || PURPLE, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
                    <Ionicons name={sb.icon || 'analytics'} size={21} color="#fff" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>{sb.name}</Text>
                    <Text style={{ fontSize: 12, color: colors.muted }} numberOfLines={1}>
                      {(sb.factors || []).length} factors{leader && leader.bySub[sc] > 0 ? ` · leading: ${leader.name} (${leader.bySub[sc]})` : ''}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color="#B5BDB9" />
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity onPress={() => setSheet('sub')} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderStyle: 'dashed', borderColor: PURPLE, borderRadius: 16, paddingVertical: 13, marginBottom: 10 }}>
              <Ionicons name="add" size={18} color={PURPLE} />
              <Text style={{ color: PURPLE, fontWeight: '800', marginLeft: 6 }}>Add sub-activity</Text>
            </TouchableOpacity>
          </>
        ) : null}
        {cur === 'result' ? (
          !opts.length || !res.subs.length ? (
            <Empty icon="trophy-outline" text={`Add ${word.toLowerCase()}s and at least one sub-activity with factors to see the result.`} />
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
                        {r.filled}/{r.total} factors filled{r.id === a.chosenId ? ' · chosen' : ''}
                      </Text>
                    </View>
                    <Text style={{ fontSize: 24, fontWeight: '800', color: k === 0 ? '#1B7F5A' : colors.text }}>{r.score}</Text>
                    <Text style={{ fontSize: 11, color: colors.muted, marginLeft: 2 }}>/100</Text>
                  </View>
                  {res.subs.map((sb, j) => (
                    <View key={sb.id} style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
                      <Text style={{ width: 110, fontSize: 11, color: colors.muted }} numberOfLines={1}>
                        {sb.name}
                      </Text>
                      <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: '#EEF1EF', overflow: 'hidden' }}>
                        <View style={{ width: `${r.bySub[j]}%`, height: 8, borderRadius: 4, backgroundColor: sb.color || PURPLE }} />
                      </View>
                      <Text style={{ width: 30, textAlign: 'right', fontSize: 11, fontWeight: '800', color: colors.text }}>{r.bySub[j]}</Text>
                    </View>
                  ))}
                </View>
              ))}
              <Text style={{ fontSize: 11, color: colors.muted, marginBottom: 12 }}>Overall score = each sub-activity's score, weighted by its importance stars. Missing values count as zero, so fill in all factors for a fair result.</Text>
              {res.ranked[0] && res.ranked[0].score > 0 && res.ranked[0].id !== a.chosenId ? (
                <Button title={`Choose ${res.ranked[0].name}`} icon="trophy-outline" loading={busy} onPress={() => choose(opts.find((o) => o.id === res.ranked[0].id), `Best analysis score: ${res.ranked[0].score}/100 (${res.subs.map((sb, j) => sb.name + ' ' + res.ranked[0].bySub[j]).join(', ')})`)} style={{ marginBottom: 10 }} />
              ) : null}
            </>
          )
        ) : null}
        {cur === 'timeline' ? (
          <>
            {myTasks.length ? null : <Empty icon="git-commit-outline" text="No tasks for this activity yet." />}
            {myTasks.map((x) => {
              const w = !x.done ? whenLabel(x.date) : null;
              const c = x.done ? PURPLE : x.date && x.date < today ? '#C0392B' : '#2D6CDF';
              return (
                <TouchableOpacity key={x.id} onPress={() => { setD({ ...x, date: x.date || '' }); setSheet('task'); }} style={[{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 16, padding: 12, marginBottom: 8, opacity: x.done ? 0.6 : 1 }, shadow]}>
                  <TouchableOpacity onPress={() => updatePlanItem(eventId, x.id, profile, { done: !x.done })} hitSlop={8} style={{ width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: c, backgroundColor: x.done ? c : '#fff', alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
                    {x.done ? <Ionicons name="checkmark" size={16} color="#fff" /> : null}
                  </TouchableOpacity>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '700', color: colors.text, textDecorationLine: x.done ? 'line-through' : 'none' }}>{x.title}</Text>
                    <Text style={{ fontSize: 11, color: colors.muted }}>{x.date ? fmtDate(x.date) : 'No date'}</Text>
                  </View>
                  {w ? <Pill text={w.t} color={w.c} /> : null}
                </TouchableOpacity>
              );
            })}
            <Button title="Add task" variant="light" icon="add" onPress={() => { setD({ title: '', date: '' }); setSheet('task'); }} style={{ marginTop: 4 }} />
          </>
        ) : null}
        {cur === 'payments' ? (
          <>
            {myPays.length ? null : <Empty icon="cash-outline" text="No payments for this activity yet." />}
            {myPays.map((p) => (
              <View key={p.id} style={[{ backgroundColor: '#fff', borderRadius: 18, padding: 12, marginBottom: 8, opacity: p.paid ? 0.6 : 1 }, shadow]}>
                <TouchableOpacity onPress={() => { setD({ ...p, amount: String(p.amount || ''), date: p.date || '' }); setSheet('payment'); }} style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '800', color: colors.text }}>{p.vendor}</Text>
                    <Text style={{ fontSize: 11, color: p.date && p.date < today && !p.paid ? '#C0392B' : colors.muted }}>
                      {p.what || 'Payment'}
                      {p.date ? ' · due ' + fmtDate(p.date) : ''}
                      {p.paid ? ' · paid' : ''}
                    </Text>
                  </View>
                  <Text style={{ fontWeight: '800', color: colors.text }}>{money(p.amount)}</Text>
                </TouchableOpacity>
                {!p.paid ? (
                  <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 8 }}>
                    <TouchableOpacity onPress={() => updatePlanItem(eventId, p.id, profile, { paid: true, paidOn: today })} style={{ paddingHorizontal: 11, paddingVertical: 7, borderRadius: 11, backgroundColor: '#F0F2F1', marginRight: 8 }}>
                      <Text style={{ fontWeight: '800', fontSize: 12, color: colors.text }}>Mark paid</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => navigation.navigate('NewRequest', { eventId, amount: p.amount, note: `${p.vendor}${p.what ? ' – ' + p.what : ''}` })} style={{ paddingHorizontal: 11, paddingVertical: 7, borderRadius: 11, backgroundColor: '#1B7F5A' }}>
                      <Text style={{ fontWeight: '800', fontSize: 12, color: '#fff' }}>Pay / raise expense</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
              </View>
            ))}
            <Button title="Add payment" variant="light" icon="add" onPress={() => { const ch = opts.find((o) => o.id === a.chosenId); setD({ vendor: ch ? ch.name : '', what: a.name, amount: '', date: '' }); setSheet('payment'); }} style={{ marginTop: 4 }} />
          </>
        ) : null}

        <Button
          title="Delete activity"
          variant="outline"
          icon="trash-outline"
          onPress={() =>
            Alert.alert(`Delete ${a.name}?`, 'Its options and notes are removed too.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Delete', style: 'destructive', onPress: () => deletePlanItem(eventId, id).then(() => navigation.goBack()).catch((e) => Alert.alert('Error', e.message)) },
            ])
          }
          style={{ marginTop: 10 }}
        />
      </Screen>

      {/* option form */}
      <Sheet visible={sheet === 'option'} onClose={() => setSheet(null)} title={opts.some((x) => x.id === d.id) ? 'Edit option' : 'New option'} footer={<Button title="Save option" loading={busy} disabled={!(d.name || '').trim()} onPress={saveOpt} />}>
        <Input label="Name (vendor, place, machine…)" value={d.name} onChangeText={(v) => setD({ ...d, name: v })} placeholder="e.g. Royal Lawns, Baner" />
        <Input label="Price (₹)" value={d.price} onChangeText={(v) => setD({ ...d, price: v })} keyboardType="decimal-pad" />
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
        <PointList label="Pros" color="#1B7F5A" items={d.pros} onChange={(v) => setD({ ...d, pros: v })} placeholder="e.g. Parking for 200 cars" />
        <PointList label="Cons" color="#C0392B" items={d.cons} onChange={(v) => setD({ ...d, cons: v })} placeholder="e.g. Far from station" />
        <Input label="Notes" value={d.note} onChangeText={(v) => setD({ ...d, note: v })} multiline placeholder="Distance, what is included, advance asked…" />
      </Sheet>

      {/* activity info */}
      <Sheet visible={sheet === 'info'} onClose={() => setSheet(null)} title="Edit activity" footer={<Button title="Save" loading={busy} disabled={!(d.name || '').trim()} onPress={() => write({ compare: !!d.compare, useTimeline: !!d.useTimeline, usePayments: !!d.usePayments, optionWord: d.word || word, name: d.name.trim(), budget: Number(d.budget) || null, due: d.due || null, owner: d.owner || null, ownerName: d.owner ? ev.memberNames?.[d.owner] || '' : null, note: (d.note || '').trim() })} />}>
        <Input label="Name" value={d.name} onChangeText={(v) => setD({ ...d, name: v })} />
        {d.compare ? <Text style={{ fontSize: 13, color: colors.muted, marginBottom: 6 }}>You are comparing</Text> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: d.compare ? 12 : 0, display: d.compare ? 'flex' : 'none' }}>
          {WORDS.map((w) => (
            <TouchableOpacity key={w} onPress={() => setD({ ...d, word: w })} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, marginRight: 6, marginBottom: 6, backgroundColor: (d.word || word) === w ? PURPLE : '#F0F2F1' }}>
              <Text style={{ fontWeight: '700', color: (d.word || word) === w ? '#fff' : colors.text }}>{w}s</Text>
            </TouchableOpacity>
          ))}
        </View>
        <Input label="Budget (₹)" value={d.budget} onChangeText={(v) => setD({ ...d, budget: v })} keyboardType="decimal-pad" />
        <DateField label="Decide by" value={d.due || ''} onChange={(v) => setD({ ...d, due: v })} optional />
        {members.length ? <Select label="Owner" value={d.owner || null} options={members} onChange={(k) => setD({ ...d, owner: k })} placeholder="Who looks after it" /> : null}
        <Input label="Notes" value={d.note} onChangeText={(v) => setD({ ...d, note: v })} multiline />
        <ActivityParts d={d} upd={(p) => setD((x) => ({ ...x, ...p }))} />
      </Sheet>

      {/* activity task */}
      <Sheet
        visible={sheet === 'task'}
        onClose={() => setSheet(null)}
        title={d.id ? 'Task' : 'New task'}
        footer={
          <View style={{ flexDirection: 'row' }}>
            {d.id ? <Button title="Delete" variant="danger" onPress={() => savePlan(() => deletePlanItem(eventId, d.id))} style={{ flex: 1, marginRight: 8 }} /> : null}
            <Button title="Save" loading={busy} disabled={!(d.title || '').trim()} onPress={() => savePlan(() => (d.id ? updatePlanItem(eventId, d.id, profile, { title: d.title.trim(), date: d.date || null }) : addPlanItem(eventId, profile, { kind: 'task', title: d.title.trim(), date: d.date || null, done: false, activityId: id, actName: a.name })))} style={{ flex: 2 }} />
          </View>
        }
      >
        <Input label="Task" value={d.title} onChangeText={(v) => setD({ ...d, title: v })} placeholder="e.g. Visit the site" />
        <DateField label="Date" value={d.date || ''} onChange={(v) => setD({ ...d, date: v })} optional />
      </Sheet>

      {/* activity payment */}
      <Sheet
        visible={sheet === 'payment'}
        onClose={() => setSheet(null)}
        title={d.id ? 'Payment' : 'New payment'}
        footer={
          <View style={{ flexDirection: 'row' }}>
            {d.id ? <Button title="Delete" variant="danger" onPress={() => savePlan(() => deletePlanItem(eventId, d.id))} style={{ flex: 1, marginRight: 8 }} /> : null}
            <Button
              title="Save"
              loading={busy}
              disabled={!(d.vendor || '').trim() || !(Number(d.amount) > 0)}
              onPress={() => {
                const data = { vendor: d.vendor.trim(), what: (d.what || '').trim(), amount: Number(d.amount), date: d.date || null };
                savePlan(() => (d.id ? updatePlanItem(eventId, d.id, profile, { ...data, paid: !!d.paid }) : addPlanItem(eventId, profile, { kind: 'payment', ...data, paid: false, activityId: id, actName: a.name })));
              }}
              style={{ flex: 2 }}
            />
          </View>
        }
      >
        <Input label="Pay to" value={d.vendor} onChangeText={(v) => setD({ ...d, vendor: v })} />
        <Input label="For" value={d.what} onChangeText={(v) => setD({ ...d, what: v })} placeholder="e.g. Advance" />
        <Input label="Amount (₹)" value={d.amount} onChangeText={(v) => setD({ ...d, amount: v })} keyboardType="decimal-pad" />
        <DateField label="Due date" value={d.date || ''} onChange={(v) => setD({ ...d, date: v })} optional />
        {d.id ? (
          <TouchableOpacity onPress={() => setD({ ...d, paid: !d.paid })} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
            <Ionicons name={d.paid ? 'checkbox' : 'square-outline'} size={22} color="#1B7F5A" />
            <Text style={{ marginLeft: 8, color: colors.text }}>Paid</Text>
          </TouchableOpacity>
        ) : null}
      </Sheet>

      {/* add sub-activity */}
      <Sheet visible={sheet === 'sub'} onClose={() => setSheet(null)} title="Add sub-activity" footer={<Button title="Add" disabled={!subName.trim()} onPress={() => addSub({ name: subName.trim() })} />}>
        <Text style={{ fontSize: 12, color: colors.muted, marginBottom: 8 }}>Ready-made ones come with the usual factors. You can change them.</Text>
        {SUB_TEMPLATES.filter((t) => !subs.some((x) => x.name === t.name)).map((t) => (
          <TouchableOpacity key={t.name} onPress={() => addSub(t)} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderTopWidth: 1, borderTopColor: '#EEF1EF' }}>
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
        <Input label="Or your own" value={subName} onChangeText={setSubName} placeholder="e.g. Market demand" style={{ marginTop: 6 }} />
      </Sheet>

      {/* compare */}
      <Sheet
        visible={sheet === 'compare'}
        onClose={() => setSheet(null)}
        title="Compare options"
        footer={<Button title={`Choose ${(opts.find((o) => o.id === pick) || {}).name || ''}`} loading={busy} disabled={!pick} onPress={() => choose(opts.find((o) => o.id === pick), reason.trim())} />}
      >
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
        <Input label="Why this one? (goes in the report)" value={reason} onChangeText={setReason} multiline placeholder="e.g. Best price and parking; distance is fine" style={{ marginTop: 12 }} />
      </Sheet>
    </View>
  );
}
