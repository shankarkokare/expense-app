import React, { useState } from 'react';
import { View, Text, Alert, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useMoneyEntries, useMasterItems } from '../../hooks';
import { addMoneyEntry, deleteMoneyEntry, addMasterItem } from '../../services/db';
import Select from '../../components/Select';
import { Card, Chips, Button, Title, Input, Empty, Loader, Label, Grid, styles as ui } from '../../components/ui';
import DateField from '../../components/DateField';
import { colors } from '../../theme';
import { money, fmtDate, todayISO, isISODate } from '../../utils/format';
import { BOOKS, PAY_MODES, sortEntries, bookSummary } from '../../utils/moneyBooks';

function Tile({ label, value, color, sub }) {
  return (
    <Card style={{ borderLeftWidth: 4, borderLeftColor: color }}>
      <Text style={{ color: colors.muted, fontWeight: '600', fontSize: 13 }}>{label}</Text>
      <Text style={{ fontSize: 17, fontWeight: '700', color, marginTop: 4 }}>{value}</Text>
      {sub ? <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>{sub}</Text> : null}
    </Card>
  );
}

const blank = () => ({ direction: 'out', amount: '', date: todayISO(), party: '', mode: 'UPI', note: '', holderId: null });

// Share market / Pratima book: loads only this book's entries
export default function MoneyBook({ book, profile }) {
  const meta = BOOKS[book];
  const entries = useMoneyEntries(profile, book);
  const isAdmin = profile.role === 'admin';
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState(blank());
  const [busy, setBusy] = useState(false);
  const [who, setWho] = useState('all');
  const [dirFilter, setDirFilter] = useState('all');
  const [holderFilter, setHolderFilter] = useState('all');
  const [newHolder, setNewHolder] = useState(null); // admin / supervisor adding an account holder
  const masters = useMasterItems();
  if (!entries || !masters) return <Loader />;

  // Share market: account holders (admin & supervisors add them; Dropdown lists → Share account holders)
  const isShare = book === 'share';
  const canAddHolder = ['admin', 'supervisor'].includes(profile.role);
  const holders = masters.filter((m) => m.list === 'shareHolder' && m.active !== false).sort((a, b) => a.name.localeCompare(b.name));
  const holderName = (id) => (holders.find((h) => h.id === id) || {}).name || '';
  const saveHolder = async () => {
    const n = (newHolder || '').trim();
    if (!n) return;
    if (holders.some((h) => h.name.toLowerCase() === n.toLowerCase())) return Alert.alert('Already added', `"${n}" is already an account holder.`);
    try {
      const ref = await addMasterItem(profile, 'shareHolder', n);
      setF((x) => ({ ...x, holderId: ref.id }));
      setNewHolder(null);
    } catch (e) {
      Alert.alert('Error', e.message);
    }
  };

  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v }));
  const scoped = entries.filter((e) => (who === 'all' || e.createdBy === who) && (!isShare || holderFilter === 'all' || (e.holderId || '__none') === holderFilter));
  const s = bookSummary(scoped, todayISO().slice(0, 7));
  const dirLabel = (k) => meta.directions.find((d) => d.key === k)?.label || k;
  const list = sortEntries(scoped.filter((e) => dirFilter === 'all' || e.direction === dirFilter));
  const creators = [...new Map(entries.map((e) => [e.createdBy, e.createdByName])).entries()];

  const save = async () => {
    if (!(Number(f.amount) > 0)) return Alert.alert('Amount', 'Enter the amount.');
    if (!isISODate(f.date)) return Alert.alert('Date', 'Choose a date.');
    setBusy(true);
    try {
      await addMoneyEntry(profile, book, { ...f, mode: f.direction === 'value' ? '' : f.mode, ...(isShare && f.holderId ? { holderId: f.holderId, holderName: holderName(f.holderId) } : { holderId: null }) });
      setF(blank());
      setAdding(false);
    } catch (e) {
      Alert.alert('Error', e.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = (e) =>
    Alert.alert('Delete this entry?', `${dirLabel(e.direction)} · ${money(e.amount)} · ${fmtDate(e.date)}`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deleteMoneyEntry(e.id).catch((x) => Alert.alert('Error', x.message)) },
    ]);

  const tiles =
    book === 'share'
      ? [
          { label: 'Total invested', value: money(s.out), color: meta.color, sub: s.monthOut ? `${money(s.monthOut)} this month` : null },
          { label: 'Withdrawn', value: money(s.in), color: colors.info, sub: `Net in market ${money(s.net)}` },
          s.latestValue
            ? {
                label: s.gain >= 0 ? 'Profit' : 'Loss',
                value: `${money(Math.abs(s.gain))}${s.gainPct != null ? ` (${Math.abs(s.gainPct)}%)` : ''}`,
                color: s.gain >= 0 ? colors.primary : colors.danger,
                sub: `Current value ${money(s.latestValue.amount)} on ${fmtDate(s.latestValue.date)}`,
              }
            : { label: 'Profit / loss', value: '—', color: colors.muted, sub: 'Add a "Current value" entry to see it' },
        ]
      : [
          { label: 'Total given', value: money(s.out), color: meta.color, sub: s.monthOut ? `${money(s.monthOut)} this month` : 'Nothing this month' },
          { label: 'Received back', value: money(s.in), color: colors.info, sub: `Net given ${money(s.net)}` },
        ];

  return (
    <View>
      {isAdmin && creators.length > 1 ? (
        <Chips options={[{ key: 'all', label: 'Everyone' }, ...creators.map(([id, name]) => ({ key: id, label: name, icon: 'person-outline' }))]} value={who} onChange={setWho} />
      ) : null}

      {isShare && holders.length ? (
        <Chips
          options={[{ key: 'all', label: 'All holders' }, ...holders.map((h) => ({ key: h.id, label: h.name, icon: 'person-circle-outline' })), ...(entries.some((e) => !e.holderId) ? [{ key: '__none', label: 'No holder' }] : [])]}
          value={holderFilter}
          onChange={setHolderFilter}
        />
      ) : null}
      <Grid items={tiles} keyExtractor={(t) => t.label} renderItem={(t) => <Tile {...t} />} />

      {adding ? (
        <Card style={{ padding: 16 }}>
          <Title style={{ marginTop: 0 }}>New {meta.title} entry</Title>
          <Label>Type</Label>
          <Chips options={meta.directions} value={f.direction} onChange={set('direction')} scroll={false} />
          <Input
            label={f.direction === 'value' ? 'Current portfolio value (₹) *' : 'Amount (₹) *'}
            value={f.amount}
            onChangeText={set('amount')}
            keyboardType="decimal-pad"
            placeholder="e.g. 25000"
          />
          <DateField label="Date" value={f.date} onChange={set('date')} />
          {isShare ? (
            <>
              <Select
                label="Account holder"
                value={f.holderId || '__none'}
                options={[{ key: '__none', label: 'Not set', icon: 'remove-circle-outline' }, ...holders.map((h) => ({ key: h.id, label: h.name, icon: 'person-circle-outline' }))]}
                onChange={(k) => set('holderId')(k === '__none' ? null : k)}
                emptyText="No account holders yet."
              />
              {canAddHolder ? (
                newHolder != null ? (
                  <View style={[ui.row, { marginTop: -6, marginBottom: 12 }]}>
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <Input value={newHolder} onChangeText={setNewHolder} placeholder="Account holder name" autoFocus />
                    </View>
                    <Button small title="Add" onPress={saveHolder} style={{ marginBottom: 14 }} />
                  </View>
                ) : (
                  <Text style={{ color: colors.primary, marginTop: -8, marginBottom: 12 }} onPress={() => setNewHolder('')}>
                    + Add account holder
                  </Text>
                )
              ) : null}
            </>
          ) : null}
          <Input label={meta.partyLabel} value={f.party} onChangeText={set('party')} placeholder={meta.partyPlaceholder} />
          {f.direction !== 'value' ? (
            <>
              <Label>Paid by</Label>
              <Chips options={PAY_MODES.map((m) => ({ key: m, label: m }))} value={f.mode} onChange={set('mode')} scroll={false} />
            </>
          ) : null}
          <Input label="Note" value={f.note} onChangeText={set('note')} placeholder="optional" />
          <View style={ui.row}>
            <Button title="Save" icon="checkmark" loading={busy} onPress={save} style={{ flex: 1, marginRight: 8 }} />
            <Button title="Cancel" variant="outline" onPress={() => { setAdding(false); setF(blank()); }} style={{ flex: 1 }} />
          </View>
        </Card>
      ) : (
        <Button title={book === 'share' ? 'Add Share Market Entry' : 'Add Money Given to Pratima'} icon="add" onPress={() => setAdding(true)} style={{ marginBottom: 14 }} />
      )}

      <Title>Entries ({list.length})</Title>
      <Chips options={[{ key: 'all', label: 'All' }, ...meta.directions]} value={dirFilter} onChange={setDirFilter} />
      {list.length === 0 ? (
        <Empty icon={meta.icon} text={entries.length ? 'No entries match.' : meta.empty} />
      ) : (
        <Card style={{ paddingVertical: 4 }}>
          {list.map((e, i) => {
            const d = meta.directions.find((x) => x.key === e.direction) || {};
            const c = e.direction === 'out' ? meta.color : e.direction === 'in' ? colors.info : colors.muted;
            return (
              <View key={e.id} style={[ui.row, { paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }]}>
                <Ionicons name={d.icon || 'ellipse-outline'} size={22} color={c} style={{ marginRight: 10 }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '700', color: colors.text }}>
                    {d.label} · <Text style={{ color: c }}>{money(e.amount)}</Text>
                  </Text>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>
                    {fmtDate(e.date)}
                    {e.holderName ? ` · ${e.holderName}` : ''}
                    {e.party ? ` · ${e.party}` : ''}
                    {e.mode ? ` · ${e.mode}` : ''}
                    {isAdmin && who === 'all' && creators.length > 1 ? ` · by ${e.createdByName}` : ''}
                  </Text>
                  {e.note ? <Text style={{ color: colors.text, fontSize: 13 }}>{e.note}</Text> : null}
                </View>
                <TouchableOpacity onPress={() => remove(e)} hitSlop={10}>
                  <Ionicons name="trash-outline" size={18} color={colors.danger} />
                </TouchableOpacity>
              </View>
            );
          })}
        </Card>
      )}
    </View>
  );
}
