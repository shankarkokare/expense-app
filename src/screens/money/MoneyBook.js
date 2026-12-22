import React, { useState } from 'react';
import { canInvest } from '../../utils/access';
import { View, Alert, TouchableOpacity } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useMoneyEntries, useMasterItems } from '../../hooks';
import { addMoneyEntry, updateMoneyEntry, deleteMoneyEntry, addMasterItem } from '../../services/db';
import Select from '../../components/Select';
import ShareDashboard, { DARK } from '../../components/ShareDashboard';
import PdfButton from '../../components/PdfButton';
import { shareDoc } from '../../utils/moneyPdf';
import { cachedPrices } from '../../utils/sharePrice';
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

const blank = () => ({ direction: 'out', amount: '', amountEdited: false, date: todayISO(), party: '', mode: 'UPI', note: '', holderId: null, shareId: null, qty: '', price: '' });
const r2 = (x) => Math.round(x * 100) / 100;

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
  const [newShare, setNewShare] = useState(null); // { name, symbol } while adding a share name
  const masters = useMasterItems();
  if (!entries || !masters) return <Loader />;

  // Share market: account holders (admin & supervisors add them; Dropdown lists → Share account holders)
  const isShare = book === 'share';
  const canAddHolder = canInvest(profile);
  const holders = masters.filter((m) => m.list === 'shareHolder' && m.active !== false).sort((a, b) => a.name.localeCompare(b.name));
  const holderName = (id) => (holders.find((h) => h.id === id) || {}).name || '';
  const shares = masters.filter((m) => m.list === 'shareName' && m.active !== false).sort((a, b) => a.name.localeCompare(b.name));
  const share = shares.find((x) => x.id === f.shareId) || null;
  const saveShare = async () => {
    const n = (newShare?.name || '').trim();
    if (!n) return Alert.alert('Share', 'Enter the share name.');
    if (shares.some((x) => x.name.toLowerCase() === n.toLowerCase())) return Alert.alert('Already added', `"${n}" is already in the list.`);
    try {
      const sym = (newShare.symbol || '').trim().toUpperCase();
      const ref = await addMasterItem(profile, 'shareName', n, sym ? { symbol: sym } : {});
      setF((x) => ({ ...x, shareId: ref.id }));
      setNewShare(null);
    } catch (e) {
      Alert.alert('Error', e.message);
    }
  };
  // quantity × price fills the amount until it is typed by hand (brokerage, charges)
  const updShare = (p) =>
    setF((x) => {
      const n = { ...x, ...p };
      if (!n.amountEdited && ('qty' in p || 'price' in p)) {
        const q = Number(n.qty);
        const pr = Number(n.price);
        n.amount = q > 0 && pr > 0 ? String(r2(q * pr)) : n.amount;
      }
      return n;
    });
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
  const scoped = entries.filter((e) => (isShare || who === 'all' || e.createdBy === who) && (!isShare || holderFilter === 'all' || (e.holderId || '__none') === holderFilter));
  const s = bookSummary(scoped, todayISO().slice(0, 7));
  const dirLabel = (k) => meta.directions.find((d) => d.key === k)?.label || k;
  const list = sortEntries(scoped.filter((e) => dirFilter === 'all' || e.direction === dirFilter));
  const creators = [...new Map(entries.map((e) => [e.createdBy, e.createdByName])).entries()];

  const save = async () => {
    if (!(Number(f.amount) > 0)) return Alert.alert('Amount', 'Enter the amount.');
    if (!isISODate(f.date)) return Alert.alert('Date', 'Choose a date.');
    setBusy(true);
    try {
      const shareFields =
        isShare && share && f.direction !== 'value'
          ? { shareId: share.id, shareName: share.name, symbol: share.symbol || '', qty: Number(f.qty) > 0 ? Number(f.qty) : null, price: Number(f.price) > 0 ? Number(f.price) : null }
          : { shareId: null, qty: null, price: null };
      const save = f.id ? (b, data) => updateMoneyEntry(f.id, profile, data) : (b, data) => addMoneyEntry(profile, b, data);
      await save(book, {
        ...f,
        mode: f.direction === 'value' ? '' : f.mode,
        ...(isShare && f.holderId ? { holderId: f.holderId, holderName: holderName(f.holderId) } : { holderId: null }),
        ...shareFields,
      });
      setF(blank());
      setAdding(false);
    } catch (e) {
      Alert.alert('Error', e.message);
    } finally {
      setBusy(false);
    }
  };

  // tap an entry to change it (people with Investments access can change every entry)
  const canChange = isShare ? canInvest(profile) : isAdmin;
  const edit = (e) => {
    if (!canChange) return;
    setF({ ...blank(), id: e.id, direction: e.direction, amount: String(e.amount || ''), amountEdited: true, date: e.date, party: e.party || '', mode: e.mode || 'UPI', note: e.note || '', holderId: e.holderId || null, shareId: e.shareId || null, qty: e.qty ? String(e.qty) : '', price: e.price ? String(e.price) : '' });
    setAdding(true);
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

  const formBlock = adding ? (
        <Card style={{ padding: 16 }}>
          <Title style={{ marginTop: 0 }}>New {meta.title} entry</Title>
          <Label>Type</Label>
          <Chips options={meta.directions} value={f.direction} onChange={set('direction')} scroll={false} />
          {isShare && f.direction !== 'value' ? (
            <>
              <Select
                label="Share"
                value={f.shareId || '__none'}
                options={[{ key: '__none', label: 'Not a single share (e.g. money added)', icon: 'remove-circle-outline' }, ...shares.map((x) => ({ key: x.id, label: x.name, sub: x.symbol ? `NSE: ${x.symbol}` : 'No symbol', icon: 'trending-up-outline' }))]}
                onChange={(k) => updShare({ shareId: k === '__none' ? null : k })}
                searchable={shares.length > 7}
              />
              {canAddHolder ? (
                newShare ? (
                  <View style={{ marginTop: -6, marginBottom: 6 }}>
                    <View style={ui.row}>
                      <View style={{ flex: 3, marginRight: 6 }}>
                        <Input value={newShare.name} onChangeText={(v) => setNewShare((x) => ({ ...x, name: v }))} placeholder="Share name, e.g. Reliance" autoFocus />
                      </View>
                      <View style={{ flex: 2 }}>
                        <Input value={newShare.symbol} onChangeText={(v) => setNewShare((x) => ({ ...x, symbol: v }))} placeholder="NSE symbol" autoCapitalize="characters" />
                      </View>
                    </View>
                    <View style={[ui.row, { marginTop: -6, marginBottom: 12 }]}>
                      <Button small title="Add share" onPress={saveShare} style={{ marginRight: 8 }} />
                      <Button small variant="outline" title="Cancel" onPress={() => setNewShare(null)} />
                    </View>
                  </View>
                ) : (
                  <Text style={{ color: colors.primary, marginTop: -8, marginBottom: 12 }} onPress={() => setNewShare({ name: '', symbol: '' })}>
                    + Add share name
                  </Text>
                )
              ) : null}
              {share ? (
                <View style={ui.row}>
                  <View style={{ flex: 1, marginRight: 6 }}>
                    <Input label="Quantity" value={f.qty} onChangeText={(v) => updShare({ qty: v })} keyboardType="decimal-pad" placeholder="e.g. 10" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Input label="Price per share (₹)" value={f.price} onChangeText={(v) => updShare({ price: v })} keyboardType="decimal-pad" placeholder="e.g. 2450" />
                  </View>
                </View>
              ) : null}
            </>
          ) : null}
          <Input
            label={f.direction === 'value' ? 'Current portfolio value (₹) *' : 'Amount (₹) *'}
            value={f.amount}
            onChangeText={(v) => (isShare ? updShare({ amount: v, amountEdited: true }) : set('amount')(v))}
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
        isShare ? (
        <TouchableOpacity onPress={() => setAdding(true)} activeOpacity={0.85} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: DARK.purple, borderRadius: 26, paddingVertical: 14, marginTop: 6, marginBottom: 14, shadowColor: DARK.purple, shadowOpacity: 0.55, shadowRadius: 14, elevation: 6 }}>
          <Ionicons name="add" size={20} color="#fff" />
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 15, marginLeft: 6 }}>Buy / Sell / Add entry</Text>
        </TouchableOpacity>
      ) : (
        <Button title="Add Money Given to Pratima" icon="add" onPress={() => setAdding(true)} style={{ marginBottom: 14 }} />
      )
      );

  if (isShare)
    return (
      <ShareDashboard
        entries={entries}
        shares={shares}
        holders={holders}
        holder={holderFilter}
        setHolder={setHolderFilter}
        onEdit={edit}
        onDelete={remove}
        canDelete={(e) => canChange || e.createdBy === profile.id}
        footer={scoped.length ? <View style={{ marginTop: 12 }}><PdfButton build={async () => shareDoc(scoped, shares, await cachedPrices())} preparedBy={profile.name} /></View> : null}
      >
        {formBlock}
      </ShareDashboard>
    );

  return (
    <View>
      {creators.length > 1 ? (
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
      {isShare && scoped.length ? <PdfButton build={async () => shareDoc(scoped, shares, await cachedPrices())} preparedBy={profile.name} /> : null}

      {formBlock}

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
              <TouchableOpacity key={e.id} activeOpacity={canChange ? 0.7 : 1} onPress={() => edit(e)} style={[ui.row, { paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }]}>
                <Ionicons name={d.icon || 'ellipse-outline'} size={22} color={c} style={{ marginRight: 10 }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '700', color: colors.text }}>
                    {d.label} · <Text style={{ color: c }}>{money(e.amount)}</Text>
                  </Text>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>
                    {fmtDate(e.date)}
                    {e.shareName ? ` · ${e.shareName}${e.qty ? ` × ${e.qty}` : ''}${e.price ? ` @ ${money(e.price)}` : ''}` : ''}
                    {e.holderName ? ` · ${e.holderName}` : ''}
                    {e.party ? ` · ${e.party}` : ''}
                    {e.mode ? ` · ${e.mode}` : ''}
                    {who === 'all' && creators.length > 1 ? ` · by ${e.createdByName}` : ''}
                  </Text>
                  {e.note ? <Text style={{ color: colors.text, fontSize: 13 }}>{e.note}</Text> : null}
                </View>
                {canChange || e.createdBy === profile.id ? (
                  <TouchableOpacity onPress={() => remove(e)} hitSlop={10}>
                    <Ionicons name="trash-outline" size={18} color={colors.danger} />
                  </TouchableOpacity>
                ) : null}
              </TouchableOpacity>
            );
          })}
        </Card>
      )}
    </View>
  );
}
