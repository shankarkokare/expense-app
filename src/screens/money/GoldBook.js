import React, { useState } from 'react';
import { View, Text, Alert, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useMoneyEntries } from '../../hooks';
import { addMoneyEntry, deleteMoneyEntry } from '../../services/db';
import { Card, Chips, Button, Title, Input, Empty, Loader, Label, styles as ui } from '../../components/ui';
import DateField from '../../components/DateField';
import { colors } from '../../theme';
import { money, fmtDate, todayISO, isISODate } from '../../utils/format';
import { PAY_MODES, sortEntries } from '../../utils/moneyBooks';
import PdfButton from '../../components/PdfButton';
import { goldDoc } from '../../utils/moneyPdf';

const GOLD = '#C9A227';
const GOLD_DARK = '#8A6D0F';
const PURITY = [
  { key: '24K', label: '24 carat (999)' },
  { key: '22K', label: '22 carat (916)' },
];
const r2 = (x) => Math.round(x * 100) / 100;
const r3 = (x) => Math.round(x * 1000) / 1000;
const blank = () => ({ date: todayISO(), purity: '22K', grams: '', ratePerGram: '', amount: '', amountEdited: false, ornament: '', shop: '', mode: 'UPI', note: '' });

// Gold purchases: date · 24K / 22K · grams · rate per gram · amount · ornaments · shop
export default function GoldBook({ profile }) {
  const entries = useMoneyEntries(profile, 'gold');
  const isAdmin = profile.role === 'admin';
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState(blank());
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('all');
  if (!entries) return <Loader />;

  // amount follows grams × rate until it is typed by hand (making charges, GST…)
  const upd = (p) =>
    setF((s) => {
      const n = { ...s, ...p };
      if (!n.amountEdited && ('grams' in p || 'ratePerGram' in p)) {
        const g = Number(n.grams);
        const r = Number(n.ratePerGram);
        n.amount = g > 0 && r > 0 ? String(r2(g * r)) : '';
      }
      return n;
    });

  const byPurity = (k) => entries.filter((e) => e.purity === k);
  const grams = (list) => r3(list.reduce((t, e) => t + Number(e.grams || 0), 0));
  const spent = (list) => r2(list.reduce((t, e) => t + Number(e.amount || 0), 0));
  const list = sortEntries(entries.filter((e) => filter === 'all' || e.purity === filter));
  const calc = Number(f.grams) > 0 && Number(f.ratePerGram) > 0 ? r2(Number(f.grams) * Number(f.ratePerGram)) : null;

  const save = async () => {
    if (!isISODate(f.date)) return Alert.alert('Date', 'Choose the purchase date.');
    if (!(Number(f.grams) > 0)) return Alert.alert('Grams', 'Enter the weight in grams.');
    if (!(Number(f.ratePerGram) > 0)) return Alert.alert('Rate', 'Enter the rate per gram.');
    if (!(Number(f.amount) > 0)) return Alert.alert('Amount', 'Enter the amount paid.');
    setBusy(true);
    try {
      await addMoneyEntry(profile, 'gold', {
        direction: 'out',
        amount: Number(f.amount),
        date: f.date,
        party: f.shop.trim(),
        mode: f.mode,
        note: f.note,
        purity: f.purity,
        grams: r3(Number(f.grams)),
        ratePerGram: r2(Number(f.ratePerGram)),
        ornament: f.ornament.trim(),
        shop: f.shop.trim(),
      });
      setF(blank());
      setAdding(false);
    } catch (e) {
      Alert.alert('Error', e.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = (e) =>
    Alert.alert('Delete this purchase?', `${e.grams} g ${e.purity} · ${money(e.amount)} · ${fmtDate(e.date)}`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deleteMoneyEntry(e.id).catch((x) => Alert.alert('Error', x.message)) },
    ]);

  return (
    <View>
      {/* summary */}
      <View style={{ backgroundColor: '#FFF8E1', borderRadius: 20, padding: 18, marginBottom: 14, borderWidth: 1, borderColor: '#F3E2A9', overflow: 'hidden' }}>
        <View style={{ position: 'absolute', right: -24, top: -24, width: 110, height: 110, borderRadius: 55, backgroundColor: GOLD + '22' }} />
        <View style={ui.row}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: GOLD, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
            <Ionicons name="diamond" size={22} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: GOLD_DARK, fontWeight: '700' }}>Total gold</Text>
            <Text style={{ fontSize: 26, fontWeight: '800', color: GOLD_DARK }}>{grams(entries)} g</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ color: GOLD_DARK, fontSize: 12 }}>Spent</Text>
            <Text style={{ fontWeight: '800', color: GOLD_DARK, fontSize: 16 }}>{money(spent(entries))}</Text>
          </View>
        </View>
        <View style={[ui.row, { marginTop: 14 }]}>
          {PURITY.map((p) => {
            const l = byPurity(p.key);
            const g = grams(l);
            return (
              <View key={p.key} style={{ flex: 1, backgroundColor: '#fff', borderRadius: 14, padding: 10, marginRight: p.key === '24K' ? 8 : 0 }}>
                <Text style={{ color: GOLD_DARK, fontWeight: '800' }}>{p.key}</Text>
                <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16 }}>{g} g</Text>
                <Text style={{ color: colors.muted, fontSize: 12 }}>{l.length ? `${money(spent(l))} · avg ${money(r2(spent(l) / (g || 1)))}/g` : 'None yet'}</Text>
              </View>
            );
          })}
        </View>
      </View>

      {adding ? (
        <Card style={{ padding: 16 }}>
          <Title style={{ marginTop: 0 }}>Gold purchase</Title>
          <DateField label="Purchase date" value={f.date} onChange={(v) => upd({ date: v })} maximumDate={todayISO()} />
          <Label>Type of gold</Label>
          <Chips options={PURITY} value={f.purity} onChange={(v) => upd({ purity: v })} scroll={false} />
          <View style={ui.row}>
            <View style={{ flex: 1, marginRight: 6 }}>
              <Input label="Weight (grams) *" value={f.grams} onChangeText={(v) => upd({ grams: v })} keyboardType="decimal-pad" placeholder="e.g. 10.5" />
            </View>
            <View style={{ flex: 1 }}>
              <Input label="Rate per gram (₹) *" value={f.ratePerGram} onChangeText={(v) => upd({ ratePerGram: v })} keyboardType="decimal-pad" placeholder="e.g. 7200" />
            </View>
          </View>
          <Input label="Amount paid (₹) *" value={f.amount} onChangeText={(v) => upd({ amount: v, amountEdited: true })} keyboardType="decimal-pad" placeholder={calc ? String(calc) : ''} />
          {calc != null ? (
            <Text style={{ color: Math.abs(Number(f.amount) - calc) > 0.009 && Number(f.amount) > 0 ? colors.warning : GOLD_DARK, marginTop: -8, marginBottom: 12, fontWeight: '600' }}>
              {f.grams} g × {money(f.ratePerGram)} = {money(calc)}
              {Math.abs(Number(f.amount) - calc) > 0.009 && Number(f.amount) > 0 ? ` · paid ${money(f.amount)} (making / GST)` : ''}
            </Text>
          ) : null}
          <Input label="Ornaments" value={f.ornament} onChangeText={(v) => upd({ ornament: v })} placeholder="e.g. Mangalsutra, 2 rings, coin" />
          <Input label="Shop name" value={f.shop} onChangeText={(v) => upd({ shop: v })} placeholder="e.g. PNG Jewellers" />
          <Label>Paid by</Label>
          <Chips options={PAY_MODES.map((m) => ({ key: m, label: m }))} value={f.mode} onChange={(v) => upd({ mode: v })} scroll={false} />
          <Input label="Note" value={f.note} onChangeText={(v) => upd({ note: v })} placeholder="optional" />
          <View style={ui.row}>
            <Button title="Save" icon="checkmark" loading={busy} onPress={save} style={{ flex: 1, marginRight: 8 }} />
            <Button title="Cancel" variant="outline" onPress={() => { setAdding(false); setF(blank()); }} style={{ flex: 1 }} />
          </View>
        </Card>
      ) : (
        <>
          <Button title="Add Gold Purchase" icon="add" onPress={() => setAdding(true)} style={{ marginBottom: 10 }} />
          {entries.length ? <PdfButton build={() => goldDoc(entries)} preparedBy={profile.name} /> : null}
        </>
      )}

      <Title>Purchases ({list.length})</Title>
      <Chips options={[{ key: 'all', label: 'All' }, ...PURITY.map((p) => ({ key: p.key, label: p.key }))]} value={filter} onChange={setFilter} />
      {list.length === 0 ? (
        <Empty icon="diamond-outline" text={entries.length ? 'No purchases match.' : 'No gold purchases yet.'} />
      ) : (
        list.map((e) => (
          <Card key={e.id} style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: '#FFF3C4', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
              <Text style={{ fontWeight: '800', color: GOLD_DARK }}>{e.purity}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', color: colors.text, fontSize: 16 }}>
                {e.grams} g <Text style={{ color: GOLD_DARK }}>· {money(e.amount)}</Text>
              </Text>
              <Text style={{ color: colors.muted, fontSize: 12 }}>
                {fmtDate(e.date)} · {money(e.ratePerGram)}/g{e.shop ? ` · ${e.shop}` : ''}
                {isAdmin && e.createdByName ? ` · by ${e.createdByName}` : ''}
              </Text>
              {e.ornament ? <Text style={{ color: colors.text, fontSize: 13, marginTop: 2 }}>💍 {e.ornament}</Text> : null}
              {e.note ? <Text style={{ color: colors.muted, fontSize: 12 }}>{e.note}</Text> : null}
            </View>
            <TouchableOpacity onPress={() => remove(e)} hitSlop={10}>
              <Ionicons name="trash-outline" size={18} color={colors.danger} />
            </TouchableOpacity>
          </Card>
        ))
      )}
    </View>
  );
}
