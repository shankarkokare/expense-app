import React, { useState } from 'react';
import { View, Alert, TouchableOpacity } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useMoneyEntries, useMasterItems } from '../../hooks';
import Select from '../../components/Select';
import { canInvest } from '../../utils/access';
import { addMoneyEntry, updateMoneyEntry, deleteMoneyEntry } from '../../services/db';
import { Card, Chips, Button, Title, Input, Empty, Loader, Label, styles as ui } from '../../components/ui';
import DateField from '../../components/DateField';
import { colors } from '../../theme';
import { moneyIn, fmtDate, todayISO, isISODate } from '../../utils/format';
import { PAY_MODES as BASE_MODES, sortEntries } from '../../utils/moneyBooks';

// gold can also be paid by card (the shop may add a card charge)
const PAY_MODES = [...BASE_MODES.slice(0, 2), 'Card', ...BASE_MODES.slice(2)];
import PdfButton from '../../components/PdfButton';
import { goldDoc } from '../../utils/moneyPdf';

const GOLD = '#B8860B';
const GOLD_DARK = '#7A5E0C';
const PURITY = [
  { key: '24K', label: '24 carat (999)' },
  { key: '22K', label: '22 carat (916)' },
];
// Gold is tracked separately per currency: bought in India (₹) or in the UAE (AED)
export const GOLD_CURRENCIES = [
  { key: 'INR', label: '₹ India', sym: '₹' },
  { key: 'AED', label: 'AED UAE', sym: 'AED' },
];
const r2 = (x) => Math.round(x * 100) / 100;
const r3 = (x) => Math.round(x * 1000) / 1000;
const curOf = (e) => e.currency || 'INR';
const TAX_DEFAULT = { INR: '3', AED: '5' }; // GST in India, VAT in the UAE
const blankItem = (purity = '22K', rate = '') => ({ name: '', purity, grams: '', rate, making: '' });
const blank = (currency = 'INR') => ({ id: null, date: todayISO(), currency, items: [blankItem()], taxPct: TAX_DEFAULT[currency], cardPct: '', amount: '', amountEdited: false, vendorId: null, shop: '', mode: 'UPI', note: '' });

// one ornament: grams × rate + its making charges
const itemGold = (it) => (Number(it.grams) > 0 && Number(it.rate) > 0 ? r2(Number(it.grams) * Number(it.rate)) : 0);
// the whole bill: all ornaments + tax (on gold + making) + card charge (on all of it, when paid by card)
function breakup(f) {
  const gold = r2(f.items.reduce((t, it) => t + itemGold(it), 0));
  const making = r2(f.items.reduce((t, it) => t + (Number(it.making) || 0), 0));
  const tax = r2(((gold + making) * (Number(f.taxPct) || 0)) / 100);
  const card = f.mode === 'Card' ? r2(((gold + making + tax) * (Number(f.cardPct) || 0)) / 100) : 0;
  return { gold, making, tax, card, total: r2(gold + making + tax + card) };
}
// older entries had a single ornament line
const itemsOf = (e) =>
  e.items && e.items.length ? e.items : [{ name: e.ornament || '', purity: e.purity || '22K', grams: e.grams || 0, rate: e.ratePerGram || 0, making: e.makingCharges || 0 }];
// grams of a purity across bills (a bill can hold 22K and 24K together)
const gramsByPurity = (list, k) => r3(list.reduce((t, e) => t + itemsOf(e).filter((it) => !k || it.purity === k).reduce((u, it) => u + Number(it.grams || 0), 0), 0));

// Gold purchases per currency: date · 24K / 22K · grams · rate per gram · amount · ornaments · shop
export default function GoldBook({ profile }) {
  const all = useMoneyEntries(profile, 'gold');
  const masters = useMasterItems() || [];
  const isAdmin = profile.role === 'admin';
  const [cur, setCur] = useState('INR');
  const [form, setForm] = useState(null); // null, or the entry being added / edited
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('all');
  if (!all) return <Loader />;

  const fmt = (n, c = cur) => moneyIn(n, c);
  const sym = (c) => (GOLD_CURRENCIES.find((x) => x.key === c) || GOLD_CURRENCIES[0]).sym;
  const entries = all.filter((e) => curOf(e) === cur);
  const f = form || blank(cur);
  const upd = (p) =>
    setForm((s0) => {
      const n = { ...(s0 || blank(cur)), ...p };
      if ('currency' in p && !s0?.id) n.taxPct = TAX_DEFAULT[p.currency] || n.taxPct;
      if (!n.amountEdited && ['items', 'taxPct', 'cardPct', 'mode', 'currency'].some((k) => k in p)) {
        const b = breakup(n);
        n.amount = b.gold ? String(b.total) : '';
      }
      return n;
    });

  const vendors = masters.filter((m) => m.list === 'goldVendor' && m.active !== false).sort((a, b) => a.name.localeCompare(b.name));
  const grams = (list, k) => gramsByPurity(list, k);
  const setItem = (i, p) => upd({ items: f.items.map((it, j) => (j === i ? { ...it, ...p } : it)) });
  const addItem = () => {
    const last = f.items[f.items.length - 1] || {};
    upd({ items: [...f.items, blankItem(last.purity || '22K', last.rate || '')] });
  };
  const dropItem = (i) => upd({ items: f.items.filter((_, j) => j !== i) });
  const spent = (list) => r2(list.reduce((t, e) => t + Number(e.amount || 0), 0));
  const list = sortEntries(entries.filter((e) => filter === 'all' || itemsOf(e).some((it) => it.purity === filter)));
  const bk = breakup(f);
  const calc = bk.gold ? bk.total : null;
  const canEdit = () => canInvest(profile);

  const save = async () => {
    if (!isISODate(f.date)) return Alert.alert('Date', 'Choose the purchase date.');
    const items = f.items.filter((it) => Number(it.grams) > 0 || (it.name || '').trim());
    if (!items.length) return Alert.alert('Ornaments', 'Add at least one ornament with its weight.');
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const n = it.name.trim() || `Ornament ${i + 1}`;
      if (!(Number(it.grams) > 0)) return Alert.alert(n, 'Enter the weight in grams.');
      if (!(Number(it.rate) > 0)) return Alert.alert(n, 'Enter the rate per gram.');
    }
    if (!(Number(f.amount) > 0)) return Alert.alert('Amount', 'Enter the amount paid.');
    const clean = items.map((it) => ({ name: it.name.trim(), purity: it.purity, grams: r3(Number(it.grams)), rate: r2(Number(it.rate)), making: r2(Number(it.making) || 0), value: itemGold(it) }));
    const totalG = r3(clean.reduce((t, it) => t + it.grams, 0));
    const purities = [...new Set(clean.map((it) => it.purity))];
    const vendor = vendors.find((v) => v.id === f.vendorId);
    const shop = vendor ? vendor.name : f.shop.trim();
    const data = {
      direction: 'out',
      amount: Number(f.amount),
      date: f.date,
      party: shop,
      mode: f.mode,
      note: f.note,
      currency: f.currency,
      items: clean,
      purity: purities.length === 1 ? purities[0] : 'Mixed',
      grams: totalG,
      ratePerGram: totalG ? r2(bk.gold / totalG) : 0,
      ornament: clean.map((it) => it.name || 'Gold').join(', '),
      shop,
      vendorId: vendor ? vendor.id : null,
      goldValue: bk.gold,
      makingCharges: bk.making,
      taxPct: Number(f.taxPct) || 0,
      taxAmount: bk.tax,
      cardChargePct: f.mode === 'Card' ? Number(f.cardPct) || 0 : 0,
      cardCharges: bk.card,
    };
    setBusy(true);
    try {
      if (f.id) await updateMoneyEntry(f.id, profile, data);
      else await addMoneyEntry(profile, 'gold', data);
      setCur(f.currency);
      setForm(null);
    } catch (e) {
      Alert.alert('Error', e.message);
    } finally {
      setBusy(false);
    }
  };

  const edit = (e) =>
    setForm({
      id: e.id,
      date: e.date,
      currency: curOf(e),
      items: itemsOf(e).map((it) => ({ name: it.name || '', purity: it.purity || '22K', grams: String(it.grams || ''), rate: String(it.rate || ''), making: it.making ? String(it.making) : '' })),
      amount: String(e.amount || ''),
      amountEdited: true,
      taxPct: e.taxPct != null ? String(e.taxPct) : '',
      cardPct: e.cardChargePct ? String(e.cardChargePct) : '',
      vendorId: e.vendorId || null,
      shop: e.vendorId ? '' : e.shop || '',
      mode: e.mode || 'UPI',
      note: e.note || '',
    });

  const remove = (e) =>
    Alert.alert('Delete this bill?', `${e.grams} g · ${fmt(e.amount, curOf(e))} · ${fmtDate(e.date)}`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deleteMoneyEntry(e.id).then(() => setForm(null)).catch((x) => Alert.alert('Error', x.message)) },
    ]);

  return (
    <View>
      {/* currency switch: each currency keeps its own totals */}
      <View style={{ flexDirection: 'row', backgroundColor: '#E9EEEB', borderRadius: 16, padding: 4, marginBottom: 16 }}>
        {GOLD_CURRENCIES.map((c) => {
          const on = c.key === cur;
          const n = all.filter((e) => curOf(e) === c.key).length;
          return (
            <TouchableOpacity key={c.key} onPress={() => { setCur(c.key); setFilter('all'); }} activeOpacity={0.85} style={{ flex: 1, paddingVertical: 9, borderRadius: 13, alignItems: 'center', backgroundColor: on ? '#fff' : 'transparent' }}>
              <Text style={{ fontWeight: '700', color: on ? colors.text : colors.muted }}>
                {c.label} <Text style={{ fontWeight: '500' }}>· {n}</Text>
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* summary for this currency */}
      <View style={{ alignItems: 'center', marginBottom: 18 }}>
        <Text style={{ color: colors.muted }}>Total gold · {cur === 'INR' ? 'India' : 'UAE'}</Text>
        <Text style={{ fontSize: 36, fontWeight: '800', color: colors.text }}>{grams(entries)} g</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', marginTop: 4 }}>
          {PURITY.map((p) => (
            <View key={p.key} style={{ backgroundColor: '#FDF6E3', borderRadius: 12, paddingHorizontal: 11, paddingVertical: 5, margin: 3 }}>
              <Text style={{ color: GOLD_DARK, fontWeight: '700', fontSize: 12 }}>
                {p.key} {grams(entries, p.key)} g
              </Text>
            </View>
          ))}
          <View style={{ backgroundColor: '#F0F2F1', borderRadius: 12, paddingHorizontal: 11, paddingVertical: 5, margin: 3 }}>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 12 }}>Paid {fmt(spent(entries))}</Text>
          </View>
        </View>
      </View>

      {form ? (
        <Card style={{ padding: 16 }}>
          <Title style={{ marginTop: 0 }}>{f.id ? 'Edit gold purchase' : 'Gold purchase'}</Title>
          <Label>Bought in</Label>
          <Chips options={GOLD_CURRENCIES.map((c) => ({ key: c.key, label: c.label }))} value={f.currency} onChange={(v) => upd({ currency: v })} scroll={false} />
          <DateField label="Purchase date" value={f.date} onChange={(v) => upd({ date: v })} maximumDate={todayISO()} />
          <Select
            label="Gold vendor"
            value={f.vendorId || '__other'}
            options={[...vendors.map((v) => ({ key: v.id, label: v.name, icon: 'storefront-outline' })), { key: '__other', label: vendors.length ? 'Another shop (type the name)' : 'Type the shop name', icon: 'create-outline' }]}
            onChange={(k) => upd({ vendorId: k === '__other' ? null : k })}
            searchable={vendors.length > 8}
          />
          {!f.vendorId ? <Input label="Shop name" value={f.shop} onChangeText={(v) => upd({ shop: v })} placeholder="e.g. PNG Jewellers" /> : null}
          {canInvest(profile) ? (
            <Text style={{ color: colors.muted, fontSize: 11, marginTop: -6, marginBottom: 12 }}>Add vendors in Dropdown lists → Gold vendors.</Text>
          ) : null}

          <View style={[ui.row, { marginBottom: 8 }]}>
            <Text style={{ flex: 1, fontSize: 15, fontWeight: '800', color: colors.text }}>Ornaments in this bill · {f.items.length}</Text>
          </View>
          {f.items.map((it, i) => (
            <View key={i} style={{ backgroundColor: '#FFFBF0', borderRadius: 16, padding: 12, marginBottom: 10, borderWidth: 1, borderColor: '#F3E6C0' }}>
              <View style={[ui.row, { marginBottom: 4 }]}>
                <View style={{ width: 26, height: 26, borderRadius: 9, backgroundColor: GOLD, alignItems: 'center', justifyContent: 'center', marginRight: 8 }}>
                  <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>{i + 1}</Text>
                </View>
                <Text style={{ flex: 1, fontWeight: '700', color: GOLD_DARK }}>{itemGold(it) ? fmt(itemGold(it) + (Number(it.making) || 0), f.currency) : 'Ornament'}</Text>
                {f.items.length > 1 ? (
                  <TouchableOpacity onPress={() => dropItem(i)} hitSlop={8}>
                    <Ionicons name="close-circle" size={22} color="#C9B98A" />
                  </TouchableOpacity>
                ) : null}
              </View>
              <Input label="Ornament" value={it.name} onChangeText={(v) => setItem(i, { name: v })} placeholder="e.g. Necklace, Ring, Coin" />
              <Chips options={PURITY.map((p) => ({ key: p.key, label: p.key }))} value={it.purity} onChange={(v) => setItem(i, { purity: v })} scroll={false} />
              <View style={ui.row}>
                <View style={{ flex: 1, marginRight: 6 }}>
                  <Input label="Grams *" value={it.grams} onChangeText={(v) => setItem(i, { grams: v })} keyboardType="decimal-pad" placeholder="10.5" />
                </View>
                <View style={{ flex: 1, marginRight: 6 }}>
                  <Input label={`Rate/g (${sym(f.currency)}) *`} value={it.rate} onChangeText={(v) => setItem(i, { rate: v })} keyboardType="decimal-pad" />
                </View>
                <View style={{ flex: 1 }}>
                  <Input label="Making" value={it.making} onChangeText={(v) => setItem(i, { making: v })} keyboardType="decimal-pad" placeholder="0" />
                </View>
              </View>
            </View>
          ))}
          <TouchableOpacity onPress={addItem} activeOpacity={0.85} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderStyle: 'dashed', borderColor: GOLD, borderRadius: 14, paddingVertical: 11, marginBottom: 14 }}>
            <Ionicons name="add" size={18} color={GOLD} />
            <Text style={{ color: GOLD_DARK, fontWeight: '800', marginLeft: 4 }}>Add another ornament</Text>
          </TouchableOpacity>
          <Input label={f.currency === 'AED' ? 'VAT % (whole bill)' : 'GST / tax % (whole bill)'} value={f.taxPct} onChangeText={(v) => upd({ taxPct: v })} keyboardType="decimal-pad" placeholder="0" />
          <Label>Paid by</Label>
          <Chips options={PAY_MODES.map((m) => ({ key: m, label: m }))} value={f.mode} onChange={(v) => upd({ mode: v })} scroll={false} />
          {f.mode === 'Card' ? (
            <Input label="Card charges %" value={f.cardPct} onChangeText={(v) => upd({ cardPct: v })} keyboardType="decimal-pad" placeholder="e.g. 1.5" />
          ) : null}
          {bk.gold ? (
            <View style={{ backgroundColor: '#FDF6E3', borderRadius: 14, padding: 12, marginBottom: 12 }}>
              {[
                [`Gold value · ${r3(f.items.reduce((t, it) => t + (Number(it.grams) || 0), 0))} g`, bk.gold],
                ['Making charges', bk.making],
                [`${f.currency === 'AED' ? 'VAT' : 'Tax'} ${Number(f.taxPct) || 0}%`, bk.tax],
                ...(f.mode === 'Card' ? [[`Card charges ${Number(f.cardPct) || 0}%`, bk.card]] : []),
              ].map(([l, v]) => (
                <View key={l} style={[ui.row, { justifyContent: 'space-between', marginBottom: 3 }]}>
                  <Text style={{ color: GOLD_DARK }}>{l}</Text>
                  <Text style={{ color: GOLD_DARK, fontWeight: '600' }}>{fmt(v, f.currency)}</Text>
                </View>
              ))}
              <View style={[ui.row, { justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: '#EAD9A8', paddingTop: 6, marginTop: 3 }]}>
                <Text style={{ color: GOLD_DARK, fontWeight: '800' }}>Total</Text>
                <Text style={{ color: GOLD_DARK, fontWeight: '800' }}>{fmt(bk.total, f.currency)}</Text>
              </View>
            </View>
          ) : null}
          <Input label={`Amount paid (${sym(f.currency)}) *`} value={f.amount} onChangeText={(v) => upd({ amount: v, amountEdited: true })} keyboardType="decimal-pad" placeholder={calc ? String(calc) : ''} />
          {calc != null && Number(f.amount) > 0 && Math.abs(Number(f.amount) - calc) > 0.009 ? (
            <Text style={{ color: colors.warning, marginTop: -8, marginBottom: 12, fontSize: 12 }}>Paid amount differs from the total above by {fmt(Math.abs(Number(f.amount) - calc), f.currency)}.</Text>
          ) : null}
          <Input label="Note" value={f.note} onChangeText={(v) => upd({ note: v })} placeholder="optional" />
          <View style={ui.row}>
            <Button title={f.id ? 'Save changes' : 'Save'} icon="checkmark" loading={busy} onPress={save} style={{ flex: 1, marginRight: 8 }} />
            <Button title="Cancel" variant="outline" onPress={() => setForm(null)} style={{ flex: 1 }} />
          </View>
          {f.id ? <Button title="Delete" icon="trash-outline" variant="danger" style={{ marginTop: 8 }} onPress={() => remove(all.find((x) => x.id === f.id) || f)} /> : null}
        </Card>
      ) : (
        <View style={[ui.row, { marginBottom: 6 }]}>
          <Button title="Add gold" icon="add" onPress={() => setForm(blank(cur))} style={{ flex: 1, marginRight: entries.length ? 8 : 0 }} />
          {entries.length ? <PdfButton build={() => goldDoc(entries, cur)} preparedBy={profile.name} /> : null}
        </View>
      )}

      <View style={[ui.row, { justifyContent: 'space-between', marginTop: 8 }]}>
        <Title>Purchases</Title>
        <Chips options={[{ key: 'all', label: 'All' }, ...PURITY.map((p) => ({ key: p.key, label: p.key }))]} value={filter} onChange={setFilter} />
      </View>
      {list.length === 0 ? (
        <Empty icon="diamond-outline" text={entries.length ? 'No purchases match.' : `No gold bought in ${cur === 'INR' ? 'India (₹)' : 'the UAE (AED)'} yet.`} />
      ) : (
        list.map((e) => (
          <TouchableOpacity
            key={e.id}
            activeOpacity={canEdit(e) ? 0.8 : 1}
            onPress={() => (canEdit(e) ? edit(e) : null)}
            style={{ backgroundColor: '#fff', borderRadius: 18, padding: 14, marginBottom: 12, borderLeftWidth: 3, borderLeftColor: GOLD, flexDirection: 'row', alignItems: 'center', shadowColor: '#0B3D2A', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2 }}
          >
            <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: '#FDF6E3', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
              <Ionicons name="diamond-outline" size={18} color={GOLD} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', color: colors.text, fontSize: 14 }} numberOfLines={1}>
                {e.ornament || 'Gold'}
              </Text>
              <Text style={{ color: colors.muted, fontSize: 11 }} numberOfLines={1}>
                {itemsOf(e).length > 1 ? `${itemsOf(e).length} ornaments · ` : ''}{e.purity} · {e.grams} g · {fmt(e.ratePerGram, curOf(e))}/g{e.makingCharges ? ` · making ${fmt(e.makingCharges, curOf(e))}` : ''}{e.taxAmount ? ` · tax ${fmt(e.taxAmount, curOf(e))}` : ''}{e.cardCharges ? ` · card ${fmt(e.cardCharges, curOf(e))}` : ''}{e.shop ? ` · ${e.shop}` : ''}
                {isAdmin && e.createdByName ? ` · by ${e.createdByName}` : ''}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end', marginLeft: 8 }}>
              <Text style={{ fontWeight: '800', color: colors.text, fontSize: 15 }}>{fmt(e.amount, curOf(e))}</Text>
              <Text style={{ color: colors.muted, fontSize: 11 }}>{fmtDate(e.date)}</Text>
            </View>
            {canEdit(e) ? <Ionicons name="create-outline" size={16} color={colors.muted} style={{ marginLeft: 8 }} /> : null}
          </TouchableOpacity>
        ))
      )}
    </View>
  );
}
