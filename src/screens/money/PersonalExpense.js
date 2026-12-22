import React, { useState } from 'react';
import { View, Alert, TouchableOpacity } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useMoneyEntries, useUsers, useMasterItems, useFundUses } from '../../hooks';
import { addMoneyEntry, deleteMoneyEntry } from '../../services/db';
import { Card, Chips, Button, Title, Input, Empty, Loader, Label, Grid, styles as ui } from '../../components/ui';
import Select from '../../components/Select';
import DateField from '../../components/DateField';
import PayButtons from '../../components/PayButtons';
import { colors } from '../../theme';
import { money, fmtDate, todayISO, isISODate } from '../../utils/format';
import { isValidVpa } from '../../utils/upi';
import { PAY_MODES, sortEntries, receivedBalances, receivedTitle } from '../../utils/moneyBooks';
import PdfButton from '../../components/PdfButton';
import { pocketDoc } from '../../utils/moneyPdf';

const COLOR = '#C2185B';
const blank = () => ({ to: null, amount: '', date: todayISO(), note: '', receivedId: null, upiId: '', mode: 'Cash' });

function Tile({ label, value, color, sub }) {
  return (
    <Card style={{ borderLeftWidth: 4, borderLeftColor: color }}>
      <Text style={{ color: colors.muted, fontWeight: '600', fontSize: 13 }}>{label}</Text>
      <Text style={{ fontSize: 17, fontWeight: '700', color, marginTop: 4 }}>{value}</Text>
      {sub ? <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>{sub}</Text> : null}
    </Card>
  );
}

// Pocket money: admin gives money to a person (admin's list) or an app user / supervisor.
// Users and supervisors see only the money given to them.
export default function PersonalExpense({ profile }) {
  const isAdmin = profile.role === 'admin';
  const entries = useMoneyEntries(profile, 'personal');
  if (!entries) return <Loader />;
  return isAdmin ? <AdminPersonal profile={profile} entries={entries} /> : <MyMoney entries={entries} />;
}

function EntryRow({ e, i, onDelete }) {
  return (
    <View style={[ui.row, { paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }]}>
      <Ionicons name="arrow-up-circle-outline" size={22} color={COLOR} style={{ marginRight: 10 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '700', color: colors.text }}>
          {e.party} · <Text style={{ color: COLOR }}>{money(e.amount)}</Text>
        </Text>
        <Text style={{ color: colors.muted, fontSize: 12 }}>
          {fmtDate(e.date)}
          {e.mode ? ` · ${e.mode}` : ''}
          {e.payRef ? ` · Ref ${e.payRef}` : ''}
          {e.receivedLabel ? ` · from ${e.receivedLabel}` : ''}
        </Text>
        {e.note ? <Text style={{ color: colors.text, fontSize: 13 }}>{e.note}</Text> : null}
      </View>
      {onDelete ? (
        <TouchableOpacity onPress={() => onDelete(e)} hitSlop={10}>
          <Ionicons name="trash-outline" size={18} color={colors.danger} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

function MyMoney({ entries }) {
  const list = sortEntries(entries);
  const total = list.reduce((t, e) => t + Number(e.amount || 0), 0);
  return (
    <View>
      <Tile label="Money given to you" value={money(total)} color={COLOR} sub={`${list.length} payment${list.length === 1 ? '' : 's'}`} />
      {list.length === 0 ? (
        <Empty icon="wallet-outline" text="No money given to you yet." />
      ) : (
        <Card style={{ paddingVertical: 4 }}>
          {list.map((e, i) => (
            <EntryRow key={e.id} e={e} i={i} />
          ))}
        </Card>
      )}
    </View>
  );
}

function AdminPersonal({ profile, entries }) {
  const users = useUsers() || [];
  const masters = useMasterItems() || [];
  const received = useMoneyEntries(profile, 'received');
  const uses = useFundUses();
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState(blank());
  const [busy, setBusy] = useState(false);
  const [who, setWho] = useState('all');
  if (!received || !uses) return <Loader />;

  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v }));
  const persons = masters.filter((m) => m.list === 'person' && m.active !== false).sort((a, b) => a.name.localeCompare(b.name));
  const appUsers = users.filter((u) => u.status === 'approved' && ['user', 'supervisor'].includes(u.role)).sort((a, b) => a.name.localeCompare(b.name));
  const toOptions = [
    ...persons.map((p) => ({ key: 'p:' + p.id, label: p.name, icon: 'people-outline', sub: 'Person' + (p.upiId ? ' · ' + p.upiId : '') })),
    ...appUsers.map((u) => ({ key: 'u:' + u.id, label: u.name, icon: u.role === 'supervisor' ? 'briefcase-outline' : 'person-outline', sub: (u.role === 'supervisor' ? 'Supervisor' : 'User') + (u.upiId ? ' · ' + u.upiId : '') })),
  ];
  const pickTo = (k) => {
    const [kind, id] = k.split(':');
    const rec = kind === 'p' ? persons.find((p) => p.id === id) : appUsers.find((u) => u.id === id);
    setF((s) => ({ ...s, to: { kind, id, name: rec.name }, upiId: rec.upiId || '' }));
  };

  const balances = receivedBalances(received, entries, uses);
  const fundOptions = sortEntries(received)
    .filter((r) => balances[r.id] > 0 || r.id === f.receivedId)
    .map((r) => ({ key: r.id, label: `${money(balances[r.id])} left`, sub: `${receivedTitle(r)} · ${fmtDate(r.date)} · ${money(r.amount)}`, icon: 'wallet-outline' }));
  const pastNotes = [...new Set(sortEntries(entries).map((e) => e.note).filter(Boolean))].slice(0, 6);

  const check = () => {
    if (!f.to) return 'Choose who the money is for.';
    if (!(Number(f.amount) > 0)) return 'Enter the amount.';
    if (!isISODate(f.date)) return 'Choose a date.';
    return null;
  };
  const save = async ({ mode, ref }) => {
    const r = f.receivedId ? received.find((x) => x.id === f.receivedId) : null;
    setBusy(true);
    try {
      await addMoneyEntry(profile, 'personal', {
        direction: 'out',
        amount: f.amount,
        date: f.date,
        party: f.to.name,
        mode,
        note: f.note,
        personId: f.to.kind === 'p' ? f.to.id : null,
        recipientUid: f.to.kind === 'u' ? f.to.id : null,
        receivedId: r ? r.id : null,
        receivedLabel: r ? `${receivedTitle(r)} (${fmtDate(r.date)})` : null,
        payRef: ref || null,
        upiId: f.upiId.trim() || null,
      });
      setF(blank());
      setAdding(false);
      Alert.alert('Saved', `${money(f.amount)} given to ${f.to.name}.`);
    } catch (e) {
      Alert.alert('Error', e.message);
    } finally {
      setBusy(false);
    }
  };
  const saveManual = () => {
    const err = check();
    if (err) return Alert.alert('Missing detail', err);
    const bal = f.receivedId ? balances[f.receivedId] : null;
    if (bal != null && Number(f.amount) > bal + 1e-9)
      return Alert.alert('More than the received fund', `Only ${money(bal)} is left in the chosen received entry. Save anyway?`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Save', onPress: () => save({ mode: f.mode }) },
      ]);
    save({ mode: f.mode });
  };

  const scoped = entries.filter((e) => who === 'all' || e.party === who);
  const list = sortEntries(scoped);
  const total = scoped.reduce((t, e) => t + Number(e.amount || 0), 0);
  const month = todayISO().slice(0, 7);
  const monthTotal = scoped.filter((e) => (e.date || '').startsWith(month)).reduce((t, e) => t + Number(e.amount || 0), 0);
  const names = [...new Set(entries.map((e) => e.party))];
  const err = check();

  return (
    <View>
      {names.length > 1 ? <Chips options={[{ key: 'all', label: 'Everyone' }, ...names.map((n) => ({ key: n, label: n, icon: 'person-outline' }))]} value={who} onChange={setWho} /> : null}
      <Grid
        items={[
          { label: 'Total given', value: money(total), color: COLOR, sub: `${list.length} payment${list.length === 1 ? '' : 's'}` },
          { label: 'This month', value: money(monthTotal), color: colors.info },
        ]}
        keyExtractor={(t) => t.label}
        renderItem={(t) => <Tile {...t} />}
      />

      {adding ? (
        <Card style={{ padding: 16 }}>
          <Title style={{ marginTop: 0 }}>Give money</Title>
          {toOptions.length ? (
            <Select label="Give to *" value={f.to ? `${f.to.kind}:${f.to.id}` : null} options={toOptions} onChange={pickTo} placeholder="Person, user or supervisor" searchable={toOptions.length > 8} />
          ) : (
            <Text style={{ color: colors.muted, marginBottom: 10 }}>Add persons in More → Dropdown Lists → Persons.</Text>
          )}
          <Input label="Amount (₹) *" value={f.amount} onChangeText={set('amount')} keyboardType="decimal-pad" placeholder="e.g. 5000" />
          <DateField label="Date" value={f.date} onChange={set('date')} />
          <Input label="What for" value={f.note} onChangeText={set('note')} placeholder="e.g. Household, Medical, Shopping" />
          {pastNotes.length ? <Chips options={pastNotes.map((n) => ({ key: n, label: n }))} value={f.note} onChange={set('note')} /> : null}
          {fundOptions.length ? (
            <Select
              label="Paid from received funds (optional)"
              value={f.receivedId || '__none'}
              options={[{ key: '__none', label: 'Not linked', icon: 'remove-circle-outline' }, ...fundOptions]}
              onChange={(k) => set('receivedId')(k === '__none' ? null : k)}
            />
          ) : null}
          <Input label="UPI ID (for PhonePe)" value={f.upiId} onChangeText={set('upiId')} autoCapitalize="none" placeholder="e.g. 9876543210@ybl" />

          {!err && isValidVpa(f.upiId.trim()) ? (
            <PayButtons
              amount={Number(f.amount)}
              vendor={{ name: f.to.name, upiId: f.upiId.trim() }}
              note={f.note || 'Pocket money'}
              refCode={'PE-' + Date.now().toString(36).toUpperCase()}
              profile={profile}
              onResult={(r) => save({ mode: r.mode, ref: r.ref })}
            />
          ) : null}

          <Label>Or record a payment made another way</Label>
          <Chips options={PAY_MODES.map((m) => ({ key: m, label: m }))} value={f.mode} onChange={set('mode')} scroll={false} />
          <View style={ui.row}>
            <Button title="Save" icon="checkmark" loading={busy} onPress={saveManual} style={{ flex: 1, marginRight: 8 }} />
            <Button title="Cancel" variant="outline" onPress={() => { setAdding(false); setF(blank()); }} style={{ flex: 1 }} />
          </View>
        </Card>
      ) : (
        <>
          <Button title="Give Money" icon="add" onPress={() => setAdding(true)} style={{ marginBottom: 10 }} />
          {entries.length ? <PdfButton build={() => pocketDoc(entries)} preparedBy={profile.name} /> : null}
        </>
      )}

      <Title>Payments ({list.length})</Title>
      {list.length === 0 ? (
        <Empty icon="wallet-outline" text="No pocket money given yet." />
      ) : (
        <Card style={{ paddingVertical: 4 }}>
          {list.map((e, i) => (
            <EntryRow
              key={e.id}
              e={e}
              i={i}
              onDelete={(x) =>
                Alert.alert('Delete this payment?', `${x.party} · ${money(x.amount)} · ${fmtDate(x.date)}`, [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Delete', style: 'destructive', onPress: () => deleteMoneyEntry(x.id).catch((er) => Alert.alert('Error', er.message)) },
                ])
              }
            />
          ))}
        </Card>
      )}
    </View>
  );
}
