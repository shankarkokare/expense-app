import React, { useState } from 'react';
import { View, TouchableOpacity, Alert, ScrollView, Share } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle } from 'react-native-svg';
import { useAuth } from '../../context/AuthContext';
import { useEvent, usePlan } from '../../hooks';
import { addPlanItem, updatePlanItem, deletePlanItem, purchaseForEvent } from '../../services/plan';
import Production from './Production';
import { Screen, Input, Button, Empty, Loader } from '../../components/ui';
import Sheet from '../../components/Sheet';
import DateField from '../../components/DateField';
import Select from '../../components/Select';
import { colors } from '../../theme';
import { money, fmtDate, todayISO } from '../../utils/format';
import { shareEventPlan, planSummary } from '../../utils/planPdf';
import { PURPLE, ACT_TEMPLATES, stageOf, daysTo, whenLabel, shadow, Pill } from './planShared';
import { REQ_COLOR, reqAmount } from './RequirementsDetail';

const TABS = ['Overview', 'Activities', 'Production', 'Timeline', 'Expenses needed', 'Report'];

// Event management: plan activities (compare options with pros & cons), a timeline of tasks, upcoming payments and a report
export default function EventManage({ navigation, route }) {
  const { profile } = useAuth();
  const eventId = route.params.eventId;
  const spent = Number(route.params.spent) || 0;
  const ev = useEvent(eventId);
  const plan = usePlan(eventId);
  const [tab, setTab] = useState(route.params.tab || 'Overview');
  const [sheet, setSheet] = useState(null); // { kind, data }
  const [busy, setBusy] = useState(false);
  if (ev === false) return <Empty text="This event is not available." />;
  if (!ev || !plan) return <Loader />;

  const s = planSummary(ev, plan, spent);
  const today = todayISO();
  const members = Object.entries(ev.memberNames || {}).map(([k, v]) => ({ key: k, label: v, icon: 'person-outline' }));
  const save = async (fn) => {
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
  const upd = (p) => setSheet((x) => ({ ...x, data: { ...x.data, ...p } }));
  const d = sheet ? sheet.data : {};

  const tabsBar = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14, flexGrow: 0 }}>
      {TABS.map((t) => (
        <TouchableOpacity key={t} onPress={() => setTab(t)} style={[{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: 14, marginRight: 6, backgroundColor: tab === t ? PURPLE : '#fff' }, tab === t ? null : shadow]}>
          <Text style={{ fontSize: 13, fontWeight: '800', color: tab === t ? '#fff' : colors.muted }}>{t}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );

  // ---------- overview ----------
  const overview = () => {
    const n = daysTo(ev.startDate);
    const total = s.acts.length;
    const r = 34;
    const C = 2 * Math.PI * r;
    const next = [
      ...s.tasks.filter((x) => !x.done).map((x) => ({ id: x.id, icon: 'checkbox-outline', c: '#2D6CDF', t: x.title, sub: x.date ? fmtDate(x.date) : 'No date', date: x.date || '9', go: () => setTab('Timeline') })),
      ...s.pays.filter((x) => !x.paid).map((x) => ({ id: x.id, icon: 'cash-outline', c: '#1B7F5A', t: `Buy ${x.what || x.vendor}`, sub: `${money(x.amount)}${x.what && x.vendor ? ' · ' + x.vendor : ''}`, date: x.date || '9', go: () => setTab('Expenses needed') })),
      ...s.acts.filter((a) => a.due && !['final', 'done'].includes(a.status)).map((a) => ({ id: a.id, icon: a.icon || 'list', c: a.color || PURPLE, t: `Finalise ${a.name.toLowerCase()}`, sub: `${(a.options || []).length} options · ${stageOf(a.status).label.toLowerCase()}`, date: a.due, go: () => navigation.navigate('ActivityDetail', { eventId, id: a.id }) })),
    ]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 4);
    const pct = (v) => (s.budget ? Math.max(0, Math.min(1, v / s.budget)) : 0);
    return (
      <>
        <View style={{ backgroundColor: '#D81B60', borderRadius: 26, padding: 18, flexDirection: 'row', alignItems: 'center', overflow: 'hidden', marginBottom: 14 }}>
          <View style={{ position: 'absolute', right: -30, top: -40, width: 120, height: 120, borderRadius: 60, backgroundColor: 'rgba(255,255,255,0.1)' }} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: 'rgba(255,255,255,0.9)', fontSize: 12 }} numberOfLines={1}>
              {ev.name}
              {ev.startDate ? ' · ' + fmtDate(ev.startDate) : ''}
            </Text>
            <Text style={{ color: '#fff', fontSize: 30, fontWeight: '800' }}>{n == null ? 'No date' : n > 0 ? `${n} day${n === 1 ? '' : 's'}` : n === 0 ? 'Today!' : 'Over'}</Text>
            <Text style={{ color: 'rgba(255,255,255,0.9)', fontSize: 12 }}>{n > 0 ? 'to go' : ' '}</Text>
          </View>
          <View style={{ width: 84, height: 84 }}>
            <Svg width={84} height={84}>
              <Circle cx={42} cy={42} r={r} stroke="rgba(255,255,255,0.25)" strokeWidth={9} fill="none" />
              <Circle cx={42} cy={42} r={r} stroke="#fff" strokeWidth={9} fill="none" strokeLinecap="round" strokeDasharray={`${total ? (C * s.done) / total : 0} ${C}`} transform="rotate(-90 42 42)" />
            </Svg>
            <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 18 }}>
                {s.done}/{total}
              </Text>
              <Text style={{ color: '#fff', fontSize: 10 }}>done</Text>
            </View>
          </View>
        </View>
        <View style={[{ backgroundColor: '#fff', borderRadius: 22, padding: 16, marginBottom: 14 }, shadow]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: colors.muted }}>Budget</Text>
            <Text style={{ color: colors.text, fontWeight: '800' }}>{s.budget ? money(s.budget) : 'Not set'}</Text>
          </View>
          <View style={{ height: 10, borderRadius: 5, backgroundColor: '#EEF1EF', flexDirection: 'row', overflow: 'hidden', marginTop: 8 }}>
            <View style={{ flex: pct(s.spent), backgroundColor: '#1B7F5A' }} />
            <View style={{ flex: pct(Math.max(0, s.booked - s.spent)), backgroundColor: '#F5B700' }} />
            <View style={{ flex: Math.max(0, 1 - pct(s.spent) - pct(Math.max(0, s.booked - s.spent))) }} />
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 }}>
            {[
              ['Spent ' + money(s.spent), '#1B7F5A'],
              ['Booked ' + money(s.booked), '#F5B700'],
              ['Still needed ' + money(s.toPay), '#E8710A'],
            ].map(([t, c]) => (
              <View key={t} style={{ flexDirection: 'row', alignItems: 'center', marginRight: 12, marginBottom: 2 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c, marginRight: 5 }} />
                <Text style={{ fontSize: 11, color: colors.text }}>{t}</Text>
              </View>
            ))}
          </View>
        </View>
        <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text, marginBottom: 8 }}>Next up</Text>
        {next.length ? (
          <View style={[{ backgroundColor: '#fff', borderRadius: 22, paddingHorizontal: 14 }, shadow]}>
            {next.map((x, i) => {
              const w = whenLabel(x.date === '9' ? null : x.date);
              return (
                <TouchableOpacity key={x.id} onPress={x.go} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: '#EEF1EF' }}>
                  <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: x.c + '18', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
                    <Ionicons name={x.icon} size={17} color={x.c} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '700', color: colors.text }} numberOfLines={1}>
                      {x.t}
                    </Text>
                    <Text style={{ fontSize: 11, color: colors.muted }}>{x.sub}</Text>
                  </View>
                  {w ? <Pill text={w.t} color={w.c} /> : x.date !== '9' ? <Pill text={fmtDate(x.date)} color="#2D6CDF" /> : null}
                </TouchableOpacity>
              );
            })}
          </View>
        ) : (
          <Empty icon="sparkles-outline" text="Nothing due. Add activities, tasks and payments to plan the event." />
        )}
      </>
    );
  };

  // ---------- activities ----------
  const activities = () => {
    const used = new Set(s.acts.map((a) => a.name));
    const sugg = ACT_TEMPLATES.filter((t) => !used.has(t.name)).slice(0, 6);
    return (
      <>
        {s.acts.length ? null : <Empty icon="list-outline" text="No activities yet. Tap a suggestion below or + Activity." />}
        {s.acts
          .sort((a, b) => (a.due || '9').localeCompare(b.due || '9'))
          .map((a) => {
            const st = stageOf(a.status);
            const ch = (a.options || []).find((o) => o.id === a.chosenId);
            return (
              <TouchableOpacity key={a.id} onPress={() => navigation.navigate('ActivityDetail', { eventId, id: a.id })} activeOpacity={0.85} style={[{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 20, padding: 14, marginBottom: 10 }, shadow]}>
                <View style={{ width: 44, height: 44, borderRadius: 15, backgroundColor: a.color || PURPLE, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
                  <Ionicons name={a.icon || 'list'} size={21} color="#fff" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }} numberOfLines={1}>
                    {a.name}
                  </Text>
                  <Text style={{ fontSize: 12, color: colors.muted }} numberOfLines={1}>
                    {(a.subs || []).filter((x) => x.type).length
                      ? (a.subs || [])
                          .filter((x) => x.type)
                          .map((x) => {
                            const f = x.type === 'analysis' && (x.options || []).find((o) => o.id === x.chosenId);
                            return f ? `✓ ${f.name}` : x.name;
                          })
                          .join(' · ')
                      : ch
                      ? ch.name
                      : 'No sub-activities yet'}
                    {a.budget ? ` · budget ${money(a.budget)}` : ''}
                  </Text>
                </View>
                <Pill text={st.label} color={st.color} />
              </TouchableOpacity>
            );
          })}
        {sugg.length ? (
          <>
            <Text style={{ fontSize: 12, color: colors.muted, marginTop: 6, marginBottom: 6 }}>Suggested — tap to add</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {sugg.map((t) => (
                <TouchableOpacity key={t.name} onPress={() => setSheet({ kind: 'activity', data: { name: t.name, icon: t.icon, color: t.color, } })} style={{ flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderStyle: 'dashed', borderColor: t.color + '88', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 7, marginRight: 6, marginBottom: 6 }}>
                  <Ionicons name={t.icon} size={13} color={t.color} />
                  <Text style={{ color: t.color, fontWeight: '700', fontSize: 12, marginLeft: 5 }}>{t.name}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        ) : null}
      </>
    );
  };

  // ---------- timeline ----------
  const timeline = () => {
    const list = [...s.tasks].sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
    if (!list.length) return <Empty icon="git-commit-outline" text="No tasks yet. Add steps like Book venue, Pay advance, Send invites." />;
    return list.map((x, i) => {
      const late = !x.done && x.date && x.date < today;
      const w = !x.done ? whenLabel(x.date) : null;
      const c = x.done ? PURPLE : late ? '#C0392B' : '#2D6CDF';
      return (
        <View key={x.id} style={{ flexDirection: 'row' }}>
          <View style={{ width: 52, alignItems: 'center' }}>
            <Text style={{ fontSize: 11, fontWeight: '800', color: late ? '#C0392B' : colors.muted }}>{x.date ? fmtDate(x.date).replace(/ \d{4}$/, '') : '—'}</Text>
            {i < list.length - 1 ? <View style={{ flex: 1, width: 2, backgroundColor: '#E3E0F0', marginTop: 4 }} /> : null}
          </View>
          <TouchableOpacity onPress={() => setSheet({ kind: 'task', data: { ...x } })} activeOpacity={0.85} style={[{ flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 16, padding: 12, marginBottom: 10, opacity: x.done ? 0.6 : 1 }, shadow]}>
            <TouchableOpacity onPress={() => updatePlanItem(eventId, x.id, profile, { done: !x.done }).catch((e) => Alert.alert('Error', e.message))} hitSlop={8} style={{ width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: c, backgroundColor: x.done ? c : '#fff', alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
              {x.done ? <Ionicons name="checkmark" size={16} color="#fff" /> : null}
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', color: colors.text, textDecorationLine: x.done ? 'line-through' : 'none' }}>{x.title}</Text>
              {x.actName ? <Text style={{ fontSize: 11, color: colors.muted }}>{x.actName}</Text> : null}
            </View>
            {x.done ? <Pill text="Done" color={PURPLE} /> : w ? <Pill text={w.t} color={w.c} /> : null}
          </TouchableOpacity>
        </View>
      );
    });
  };

  // ---------- payments ----------
  // ---------- expenses needed (estimates) — admin purchases them into real event expenses ----------
  const needed = () => {
    const isAdmin = profile.role === 'admin';
    const rows = [
      ...s.pays.map((p) => ({ key: 'p' + p.id, kind: 'plan', src: p, title: p.what || p.vendor || 'Item', sub: [p.actName, p.what ? p.vendor : null].filter(Boolean).join(' · '), amount: Number(p.amount) || 0, date: p.date, done: !!(p.purchased || p.paid), doneAmt: p.purchasedAmount })),
      ...s.reqs.filter((r) => reqAmount(r) > 0).map((r) => ({ key: 'r' + r.actId + r.id, kind: 'req', src: r, title: r.name, sub: [r.actName, r.quoteFrom].filter(Boolean).join(' · '), amount: reqAmount(r), date: null, done: !!r.paid, doneAmt: r.purchasedAmount })),
    ].sort((x, y) => x.done - y.done || (x.date || '9').localeCompare(y.date || '9'));
    const still = rows.filter((r) => !r.done).reduce((t, r) => t + r.amount, 0);
    const bought = rows.filter((r) => r.done).reduce((t, r) => t + (Number(r.doneAmt) || r.amount), 0);
    const openReq = (r) => navigation.navigate('RequirementsDetail', { eventId, actId: r.actId, subId: r.subId });
    return (
      <>
        <View style={{ flexDirection: 'row', marginBottom: 12 }}>
          {[
            ['Still needed', money(still), '#E8710A'],
            ['Purchased', money(bought), '#1B7F5A'],
          ].map(([l, v, c], i) => (
            <View key={l} style={[{ flex: 1, backgroundColor: '#fff', borderRadius: 18, padding: 14, marginRight: i ? 0 : 10 }, shadow]}>
              <Text style={{ fontSize: 12, color: colors.muted }}>{l}</Text>
              <Text style={{ fontSize: 20, fontWeight: '800', color: c }}>{v}</Text>
            </View>
          ))}
        </View>
        {rows.length ? null : <Empty icon="cart-outline" text="Nothing listed yet. Add what you expect to buy, with an estimate. Requirements from activities show here too." />}
        {rows.map((r) => (
          <View key={r.key} style={[{ backgroundColor: '#fff', borderRadius: 20, padding: 14, marginBottom: 10, opacity: r.done ? 0.65 : 1 }, shadow]}>
            <TouchableOpacity onPress={() => (r.kind === 'plan' ? setSheet({ kind: 'payment', data: { ...r.src, amount: String(r.src.amount || '') } }) : openReq(r.src))} activeOpacity={0.85} style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: (r.done ? '#1B7F5A' : '#E8710A') + '18', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
                <Ionicons name={r.done ? 'checkmark' : r.kind === 'req' ? 'cube-outline' : 'cart-outline'} size={19} color={r.done ? '#1B7F5A' : '#E8710A'} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }} numberOfLines={1}>
                  {r.title}
                </Text>
                <Text style={{ fontSize: 11, color: r.date && r.date < todayISO() && !r.done ? '#C0392B' : colors.muted }} numberOfLines={1}>
                  {[r.sub, r.date ? 'needed by ' + fmtDate(r.date) : null].filter(Boolean).join(' · ') || 'Estimate'}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>{money(r.done && r.doneAmt ? r.doneAmt : r.amount)}</Text>
                <Text style={{ fontSize: 10, color: r.done ? '#1B7F5A' : '#E8710A' }}>{r.done ? 'purchased · paid' : 'estimate'}</Text>
              </View>
            </TouchableOpacity>
            {!r.done ? (
              <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 10 }}>
                {isAdmin ? (
                  <TouchableOpacity onPress={() => setSheet({ kind: 'purchase', data: { row: r, amount: String(r.amount || ''), paidTo: r.kind === 'plan' ? r.src.vendor || '' : r.src.quoteFrom || '', date: todayISO(), mode: 'UPI', ref: '', note: '' } })} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#1B7F5A', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8 }}>
                    <Ionicons name="cart-outline" size={14} color="#fff" />
                    <Text style={{ fontWeight: '800', fontSize: 12, color: '#fff', marginLeft: 6 }}>Purchase</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity onPress={() => navigation.navigate('NewRequest', { eventId, amount: r.amount, note: r.title })} style={{ backgroundColor: '#1B7F5A', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 }}>
                    <Text style={{ fontWeight: '800', fontSize: 12, color: '#fff' }}>Raise expense</Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : null}
          </View>
        ))}
      </>
    );
  };
  const doPurchase = async () => {
    const { row, amount, paidTo, date, mode, ref, note } = sheet.data;
    if (!(Number(amount) > 0)) return Alert.alert('Amount', 'Enter the amount paid.');
    setBusy(true);
    try {
      const expenseId = await purchaseForEvent(profile, ev, { title: row.title, amount: Number(amount), paidTo: paidTo.trim(), date, mode, ref: ref.trim(), note: note.trim(), estimate: row.amount });
      const mark = { purchased: true, paid: true, paidOn: date, purchasedAmount: Number(amount), expenseId };
      if (row.kind === 'plan') await updatePlanItem(eventId, row.src.id, profile, mark);
      else {
        const act = s.acts.find((x) => x.id === row.src.actId);
        await updatePlanItem(eventId, act.id, profile, { subs: (act.subs || []).map((sb) => (sb.id === row.src.subId ? { ...sb, items: (sb.items || []).map((it) => (it.id === row.src.id ? { ...it, ...mark } : it)) } : sb)) });
      }
      setSheet(null);
      Alert.alert('Purchased', `${row.title} is recorded as a paid expense of ${ev.name}.`);
    } catch (e) {
      Alert.alert('Could not record', e.message);
    } finally {
      setBusy(false);
    }
  };

  // ---------- report ----------
  const report = () => (
    <>
      <View style={[{ backgroundColor: '#fff', borderRadius: 20, padding: 16, marginBottom: 14 }, shadow]}>
        <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text }}>{ev.name} — event plan</Text>
        <Text style={{ color: colors.muted, fontSize: 12, marginTop: 4, lineHeight: 18 }}>
          The PDF has the summary, every activity with all its options, prices, ratings, pros and cons, the chosen option and why, the timeline and every payment.
        </Text>
        <Text style={{ color: colors.text, marginTop: 10 }}>
          {s.acts.length} activities · {s.acts.reduce((t, a) => t + (a.options || []).length, 0)} options · {s.tasks.length} tasks · {s.pays.length} payments
        </Text>
      </View>
      <Button
        title="Share PDF report"
        icon="document-text-outline"
        loading={busy}
        onPress={async () => {
          setBusy(true);
          try {
            await shareEventPlan(ev, plan, spent, profile.name);
          } catch (e) {
            Alert.alert('Could not create the report', e.message);
          } finally {
            setBusy(false);
          }
        }}
        style={{ marginBottom: 10 }}
      />
      <Button
        title="Send summary on WhatsApp"
        variant="light"
        icon="logo-whatsapp"
        onPress={() =>
          Share.share({
            message: [
              `*${ev.name}*${ev.startDate ? ' · ' + fmtDate(ev.startDate) : ''}`,
              `Budget ${money(s.budget)} · spent ${money(s.spent)} · still to pay ${money(s.toPay)}`,
              '',
              ...s.acts.map((a) => {
                const ch = (a.options || []).find((o) => o.id === a.chosenId);
                return `• ${a.name}: ${stageOf(a.status).label}${ch ? ` — ${ch.name}${ch.price ? ' ' + money(ch.price) : ''}` : ''}`;
              }),
            ].join('\n'),
          })
        }
      />
    </>
  );

  const fabFor = { Activities: ['Activity', () => setSheet({ kind: 'activity', data: { name: '', icon: 'list', color: PURPLE } })], Timeline: ['Task', () => setSheet({ kind: 'task', data: { title: '', date: '' } })], 'Expenses needed': ['Needed', () => setSheet({ kind: 'payment', data: { vendor: '', what: '', amount: '', date: '' } })] }[tab];

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        {tabsBar}
        {tab === 'Overview' ? overview() : tab === 'Activities' ? activities() : tab === 'Timeline' ? timeline() : tab === 'Expenses needed' ? needed() : tab === 'Production' ? <Production eventId={eventId} plan={plan} profile={profile} navigation={navigation} /> : report()}
        <View style={{ height: 80 }} />
      </Screen>
      {fabFor ? (
        <TouchableOpacity onPress={fabFor[1]} activeOpacity={0.85} style={{ position: 'absolute', right: 20, bottom: 28, flexDirection: 'row', alignItems: 'center', backgroundColor: PURPLE, borderRadius: 24, paddingHorizontal: 18, paddingVertical: 13, elevation: 6, shadowColor: PURPLE, shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 5 } }}>
          <Ionicons name="add" size={20} color="#fff" />
          <Text style={{ color: '#fff', fontWeight: '800', marginLeft: 6 }}>{fabFor[0]}</Text>
        </TouchableOpacity>
      ) : null}

      {/* new activity */}
      <Sheet
        visible={sheet?.kind === 'activity'}
        onClose={() => setSheet(null)}
        title="New activity"
        footer={<Button title="Add activity" loading={busy} disabled={!(d.name || '').trim()} onPress={() => save(() => addPlanItem(eventId, profile, { kind: 'activity', name: d.name.trim(), icon: d.icon, color: d.color, status: 'todo', options: [], budget: Number(d.budget) || null, due: d.due || null, owner: d.owner || null, ownerName: d.owner ? ev.memberNames?.[d.owner] || '' : null }))} />}
      >
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 }}>
          {ACT_TEMPLATES.map((t) => (
            <TouchableOpacity key={t.name} onPress={() => upd({ name: t.name, icon: t.icon, color: t.color})} style={{ flexDirection: 'row', alignItems: 'center', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6, marginRight: 6, marginBottom: 6, backgroundColor: d.name === t.name ? t.color : t.color + '14' }}>
              <Ionicons name={t.icon} size={13} color={d.name === t.name ? '#fff' : t.color} />
              <Text style={{ fontSize: 12, fontWeight: '700', marginLeft: 5, color: d.name === t.name ? '#fff' : t.color }}>{t.name}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <Input label="Activity name" value={d.name} onChangeText={(v) => upd({ name: v })} placeholder="e.g. Machine selection" />
        <Input label="Budget (₹, optional)" value={d.budget} onChangeText={(v) => upd({ budget: v })} keyboardType="decimal-pad" />
        <DateField label="Decide by (optional)" value={d.due || ''} onChange={(v) => upd({ due: v })} optional />
        {members.length ? <Select label="Owner (optional)" value={d.owner || null} options={members} onChange={(k) => upd({ owner: k })} placeholder="Who looks after it" /> : null}
      </Sheet>

      {/* task */}
      <Sheet
        visible={sheet?.kind === 'task'}
        onClose={() => setSheet(null)}
        title={d.id ? 'Task' : 'New task'}
        footer={
          <View style={{ flexDirection: 'row' }}>
            {d.id ? <Button title="Delete" variant="danger" onPress={() => save(() => deletePlanItem(eventId, d.id))} style={{ flex: 1, marginRight: 8 }} /> : null}
            <Button title="Save" loading={busy} disabled={!(d.title || '').trim()} onPress={() => save(() => (d.id ? updatePlanItem(eventId, d.id, profile, { title: d.title.trim(), date: d.date || null }) : addPlanItem(eventId, profile, { kind: 'task', title: d.title.trim(), date: d.date || null, done: false })))} style={{ flex: 1 }} />
          </View>
        }
      >
        <Input label="Task" value={d.title} onChangeText={(v) => upd({ title: v })} placeholder="e.g. Book generator" />
        <DateField label="Date" value={d.date || ''} onChange={(v) => upd({ date: v })} optional />
      </Sheet>

      {/* expense needed (estimate) */}
      <Sheet
        visible={sheet?.kind === 'payment'}
        onClose={() => setSheet(null)}
        title={d.id ? 'Expense needed' : 'New expense needed'}
        footer={
          <View style={{ flexDirection: 'row' }}>
            {d.id ? <Button title="Delete" variant="danger" onPress={() => save(() => deletePlanItem(eventId, d.id))} style={{ flex: 1, marginRight: 8 }} /> : null}
            <Button
              title="Save"
              loading={busy}
              disabled={!(d.what || '').trim() || !(Number(d.amount) > 0)}
              onPress={() => {
                const data = { what: d.what.trim(), vendor: (d.vendor || '').trim(), amount: Number(d.amount), date: d.date || null };
                save(() => (d.id ? updatePlanItem(eventId, d.id, profile, data) : addPlanItem(eventId, profile, { kind: 'payment', ...data, paid: false })));
              }}
              style={{ flex: 2 }}
            />
          </View>
        }
      >
        <Input label="What is needed" value={d.what} onChangeText={(v) => upd({ what: v })} placeholder="e.g. Generator 25 kVA" />
        <Input label="Estimated amount (₹)" value={d.amount} onChangeText={(v) => upd({ amount: v })} keyboardType="decimal-pad" />
        <DateField label="Needed by" value={d.date || ''} onChange={(v) => upd({ date: v })} optional />
        <Input label="Vendor (optional)" value={d.vendor} onChangeText={(v) => upd({ vendor: v })} placeholder="e.g. Shree Power" />
      </Sheet>

      {/* purchase: admin records it as a paid event expense */}
      <Sheet
        visible={sheet?.kind === 'purchase'}
        onClose={() => setSheet(null)}
        title={sheet?.kind === 'purchase' ? `Purchase: ${d.row.title}` : ''}
        footer={<Button title="Record purchase" icon="cart-outline" loading={busy} onPress={doPurchase} />}
      >
        {sheet?.kind === 'purchase' ? (
          <>
            <Text style={{ fontSize: 12, color: colors.muted, marginBottom: 10 }}>Saved as a paid expense in {ev.name}. Estimate was {money(d.row.amount)}.</Text>
            <Input label="Amount paid (₹)" value={d.amount} onChangeText={(v) => upd({ amount: v })} keyboardType="decimal-pad" />
            <Input label="Paid to" value={d.paidTo} onChangeText={(v) => upd({ paidTo: v })} placeholder="Vendor name" />
            <DateField label="Date" value={d.date} onChange={(v) => upd({ date: v })} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 }}>
              {['UPI', 'Cash', 'Card', 'Bank transfer', 'Cheque'].map((m) => (
                <TouchableOpacity key={m} onPress={() => upd({ mode: m })} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, marginRight: 6, marginBottom: 6, backgroundColor: d.mode === m ? '#1B7F5A' : '#F0F2F1' }}>
                  <Text style={{ fontWeight: '700', color: d.mode === m ? '#fff' : colors.text }}>{m}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Input label="UTR / reference (optional)" value={d.ref} onChangeText={(v) => upd({ ref: v })} />
            <Input label="Note (optional)" value={d.note} onChangeText={(v) => upd({ note: v })} />
            <Text style={{ fontSize: 11, color: colors.muted }}>Add the bill photo afterwards from the expense in the event's list.</Text>
          </>
        ) : null}
      </Sheet>
    </View>
  );
}
