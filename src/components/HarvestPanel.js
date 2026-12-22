import React, { useState } from 'react';
import { View, Alert, TouchableOpacity } from 'react-native';
import { Text } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { harvestCrop, addCropSale, removeCropSale, updateHarvestQty, setCropSold } from '../services/db';
import { Card, Title, Input, Button, Chips, Label, Field, Badge, styles as ui } from './ui';
import DateField from './DateField';
import { colors, CROP_STATUS } from '../theme';
import { money, fmtDate, todayISO, isISODate, diffDays } from '../utils/format';
import { HARVEST_UNITS, saleAmount, profitSummary, cropStage } from '../utils/cropSales';

const r2 = (x) => Math.round(x * 100) / 100;

export const blankSale = (date) => ({ qty: '', rate: '', amount: '', amountEdited: false, buyer: '', date: date || todayISO(), final: null });

// Quantity (optional) · rate * · final amount * · buyer · date · fully sold?
// The final amount is filled from quantity × rate and can be changed (deductions, rounding…).
export function SaleFields({ v, set, unit, maxQty, askFinal = true }) {
  const upd = (p) => {
    const next = { ...v, ...p };
    if (!next.amountEdited && ('qty' in p || 'rate' in p)) {
      const q = Number(next.qty);
      const r = Number(next.rate);
      next.amount = q > 0 && r > 0 ? String(r2(q * r)) : '';
    }
    set(next);
  };
  const calc = Number(v.qty) > 0 && Number(v.rate) > 0 ? r2(Number(v.qty) * Number(v.rate)) : null;
  // blank quantity = the whole lot
  const finalDefault = maxQty && Number(v.qty) > 0 ? Number(v.qty) >= Number(maxQty) : true;
  const isFinal = v.final == null ? finalDefault : v.final;
  return (
    <>
      <View style={ui.row}>
        <View style={{ flex: 1, marginRight: 6 }}>
          <Input label={`Quantity sold (${unit || 'units'})`} value={v.qty} onChangeText={(x) => upd({ qty: x })} keyboardType="decimal-pad" placeholder={maxQty ? `up to ${maxQty}` : 'optional'} />
        </View>
        <View style={{ flex: 1 }}>
          <Input label={`Rate per ${unit || 'unit'} (₹) *`} value={v.rate} onChangeText={(x) => upd({ rate: x })} keyboardType="decimal-pad" />
        </View>
      </View>
      <Input label="Final amount (₹) *" value={v.amount} onChangeText={(x) => upd({ amount: x, amountEdited: true })} keyboardType="decimal-pad" placeholder={calc ? String(calc) : 'Total received'} />
      {calc != null && Number(v.amount) > 0 && Math.abs(Number(v.amount) - calc) > 0.009 ? (
        <Text style={{ color: colors.warning, marginTop: -8, marginBottom: 12, fontSize: 13 }}>
          {v.qty} × {money(v.rate)} = {money(calc)} · final amount {money(v.amount)}
        </Text>
      ) : calc != null ? (
        <Text style={{ color: colors.primaryDark, fontWeight: '700', marginTop: -8, marginBottom: 12 }}>
          {v.qty} × {money(v.rate)} = {money(calc)}
        </Text>
      ) : null}
      <Input label="Buyer (optional)" value={v.buyer} onChangeText={(x) => upd({ buyer: x })} placeholder="e.g. APMC mandi, trader name" />
      <DateField label="Sale date" value={v.date} onChange={(x) => upd({ date: x })} maximumDate={todayISO()} />
      {askFinal ? (
        <>
          <Label>After this sale</Label>
          <Chips
            options={[
              { key: 'yes', label: 'Crop fully sold', icon: 'checkmark-done-outline' },
              { key: 'no', label: 'More left to sell', icon: 'cube-outline' },
            ]}
            value={isFinal ? 'yes' : 'no'}
            onChange={(k) => upd({ final: k === 'yes' })}
            scroll={false}
          />
        </>
      ) : null}
    </>
  );
}

// Error text, or null. remaining: stock left (when the harvested quantity is known)
export function saleError(v, remaining) {
  if (!(Number(v.rate) > 0)) return 'Enter the rate.';
  if (!(saleAmount(v) > 0)) return 'Enter the final amount received.';
  if (remaining != null && remaining > 0 && Number(v.qty) > remaining + 1e-9) return `Only ${remaining} left to sell.`;
  if (!isISODate(v.date)) return 'Choose the sale date.';
  return null;
}

// Sale ready to save: final amount, and "fully sold" resolved from the default when untouched
export const saleToSave = (v, unit, maxQty) => ({
  ...v,
  unit,
  amount: saleAmount(v),
  final: v.final == null ? (maxQty && Number(v.qty) > 0 ? Number(v.qty) >= Number(maxQty) : true) : v.final,
});

// Harvest form (growing crop) and harvest / sales / profit view (sell awaiting or sold)
//  canEdit: admin, supervisors and the person who registered the crop (harvest, quantity, remove sales)
//  canSell: everyone approved can sell a crop that is waiting to be sold
export default function HarvestPanel({ crop, profile, canEdit, canSell = canEdit, expenseTotal, expenseIsPartial }) {
  const [harvestDate, setHarvestDate] = useState(todayISO());
  const [qty, setQty] = useState('');
  const [unit, setUnit] = useState('Quintal');
  const [soldNow, setSoldNow] = useState('no');
  const [sale, setSale] = useState(blankSale());
  const [showSaleForm, setShowSaleForm] = useState(false);
  const [newSale, setNewSale] = useState(blankSale());
  const [editQty, setEditQty] = useState(false);
  const [busy, setBusy] = useState(false);

  const run = async (fn, msg) => {
    setBusy(true);
    try {
      await fn();
      if (msg) Alert.alert('Done', msg);
      return true;
    } catch (e) {
      Alert.alert('Error', e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  // ---------- growing crop: harvest form ----------
  if (crop.status === 'active') {
    if (!canEdit) return null;
    const submit = () => {
      if (!isISODate(harvestDate) || diffDays(crop.startDate, harvestDate) < 0) return Alert.alert('Harvest date', 'Choose a date on or after the start date.');
      if (!(Number(qty) > 0)) return Alert.alert('Quantity', 'Enter the harvested quantity.');
      let s = null;
      if (soldNow === 'yes') {
        const err = saleError(sale, Number(qty));
        if (err) return Alert.alert('Sale', err);
        const s0 = saleToSave(sale, unit, qty);
        s = { ...s0, qty: sale.qty || (s0.final ? qty : '') };
      }
      Alert.alert(
        `Mark ${crop.cropName} as harvested?`,
        `${qty} ${unit}${s ? ` · sold for ${money(s.amount)}${s.final ? '' : ' (more left to sell)'}` : ' · moves to Sell Awaiting'}`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Confirm', onPress: () => run(() => harvestCrop(crop, profile, { harvestedOn: harvestDate, qty, unit, sale: s }), s && s.final ? 'Harvest and sale recorded.' : 'Harvest recorded. The crop is now waiting to be sold.') },
        ]
      );
    };
    return (
      <Card style={{ padding: 18 }}>
        <Title style={{ marginTop: 0 }}>Harvest</Title>
        <DateField label="Harvest date" value={harvestDate} onChange={(d) => { setHarvestDate(d); setSale((x) => ({ ...x, date: d })); }} minimumDate={crop.startDate} />
        <Input label={`Harvested quantity (${unit}) *`} value={qty} onChangeText={setQty} keyboardType="decimal-pad" placeholder="e.g. 5" />
        <Label>Unit</Label>
        <Chips options={HARVEST_UNITS.map((u) => ({ key: u, label: u }))} value={unit} onChange={setUnit} scroll={false} />
        <Label>Sold?</Label>
        <Chips
          options={[
            { key: 'no', label: 'Not sold yet (Sell Awaiting)', icon: 'cube-outline' },
            { key: 'yes', label: 'Sold now', icon: 'cash-outline' },
          ]}
          value={soldNow}
          onChange={setSoldNow}
          scroll={false}
        />
        {soldNow === 'yes' ? <SaleFields v={sale} set={setSale} unit={unit} maxQty={qty} /> : null}
        <Button title="Mark as Harvested" icon="checkmark-done" loading={busy} onPress={submit} />
      </Card>
    );
  }

  const stage = cropStage(crop);
  if (stage !== 'sell_awaiting' && stage !== 'sold') return null;

  // ---------- harvested crop: stock, sales, profit ----------
  const p = profitSummary(crop, expenseTotal);
  const profitColor = p.profit >= 0 ? colors.primary : colors.danger;
  const awaiting = stage === 'sell_awaiting';

  const saveSale = async () => {
    const err = saleError(newSale, p.harvestQty ? p.remaining : null);
    if (err) return Alert.alert('Sale', err);
    const s = saleToSave(newSale, p.unit, p.harvestQty ? p.remaining : null);
    const ok = await run(() => addCropSale(crop, profile, s), s.final ? `${crop.cropName} marked as sold. ${money(s.amount)} added to Received Funds.` : `Sale saved. ${money(s.amount)} added to Received Funds.`);
    if (ok) {
      setNewSale(blankSale());
      setShowSaleForm(false);
    }
  };

  return (
    <>
      <Card>
        <View style={[ui.row, { justifyContent: 'space-between', marginBottom: 6 }]}>
          <Title style={{ marginTop: 0, marginBottom: 0 }}>Profit & loss</Title>
          <Text style={{ fontWeight: '800', fontSize: 20, color: profitColor }}>
            {p.profit >= 0 ? '' : '−'}
            {money(Math.abs(p.profit))}
          </Text>
        </View>
        <View style={[ui.row, { marginTop: 6 }]}>
          {[
            ['Total expense', p.expense, colors.danger],
            ['Total return', p.revenue, colors.primary],
            [p.profit >= 0 ? 'Profit' : 'Loss', Math.abs(p.profit), profitColor],
          ].map(([k, v, c]) => (
            <View key={k} style={{ flex: 1 }}>
              <Text style={{ color: colors.muted, fontSize: 12 }}>{k}</Text>
              <Text style={{ color: c, fontWeight: '700' }}>{money(v)}</Text>
            </View>
          ))}
        </View>
        <Text style={{ color: colors.muted, fontSize: 12, marginTop: 8 }}>
          {p.costPerUnit != null ? `Cost ${money(p.costPerUnit)}/${p.unit || 'unit'}` : ''}
          {p.pricePerUnit != null ? ` · Sold at ${money(p.pricePerUnit)}/${p.unit || 'unit'} (avg)` : ''}
          {p.perAcre != null ? ` · ${p.profit >= 0 ? 'Profit' : 'Loss'} ${money(Math.abs(p.perAcre))} per ${crop.unit || 'acre'}` : ''}
        </Text>
        {awaiting ? <Text style={{ color: colors.warning, marginTop: 6 }}>Waiting to be sold: the return updates as sales are added.</Text> : null}
        {expenseIsPartial ? <Text style={{ color: colors.muted, fontSize: 12, marginTop: 6 }}>Expense includes only the requests you can see.</Text> : null}
      </Card>

      <Card>
        <View style={[ui.row, { justifyContent: 'space-between' }]}>
          <Title style={{ marginTop: 0 }}>Harvest & sales</Title>
          <Badge meta={CROP_STATUS[stage]} />
        </View>
        <Field label="Harvested" value={`${fmtDate(crop.harvestedOn)} · ${p.harvestQty ? `${p.harvestQty} ${p.unit}` : 'quantity not recorded'}`} />
        <Field label="Actual duration" value={`${diffDays(crop.startDate, crop.harvestedOn)} days (planned ${crop.durationDays})`} />
        {p.harvestQty ? <Field label="Sold / in stock" value={`${p.soldQty} ${p.unit} sold · ${p.remaining} ${p.unit} left`} /> : null}

        {canEdit && (editQty || !p.harvestQty) ? (
          <View style={{ marginTop: 10 }}>
            <Input label={`Harvested quantity (${unit})`} value={qty} onChangeText={setQty} keyboardType="decimal-pad" />
            <Chips options={HARVEST_UNITS.map((u) => ({ key: u, label: u }))} value={unit} onChange={setUnit} scroll={false} />
            <Button
              small
              title="Save quantity"
              loading={busy}
              onPress={async () => {
                if (!(Number(qty) > 0)) return Alert.alert('Quantity', 'Enter the harvested quantity.');
                if (await run(() => updateHarvestQty(crop, profile, qty, unit))) setEditQty(false);
              }}
              style={{ alignSelf: 'flex-start' }}
            />
          </View>
        ) : canEdit ? (
          <TouchableOpacity onPress={() => { setQty(String(p.harvestQty)); setUnit(p.unit || 'Quintal'); setEditQty(true); }} style={{ marginTop: 6 }}>
            <Text style={{ color: colors.primary, fontSize: 13 }}>Edit harvested quantity</Text>
          </TouchableOpacity>
        ) : null}

        <Text style={{ color: colors.muted, fontSize: 12, marginTop: 12, marginBottom: 4 }}>SALES ({p.sales.length})</Text>
        {p.sales.length === 0 ? <Text style={{ color: colors.muted }}>No sales yet.</Text> : null}
        {[...p.sales]
          .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
          .map((s) => (
            <View key={s.id} style={[ui.row, { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }]}>
              <Ionicons name="cash-outline" size={18} color={colors.primary} style={{ marginRight: 8 }} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: colors.text }}>{money(s.amount)}</Text>
                <Text style={{ color: colors.muted, fontSize: 12 }}>
                  {fmtDate(s.date)}
                  {s.qty ? ` · ${s.qty} ${s.unit}` : ''}
                  {s.rate ? ` @ ${money(s.rate)}${s.unit ? '/' + s.unit : ''}` : ''}
                  {s.buyer ? ` · ${s.buyer}` : ''}
                  {s.byName ? ` · by ${s.byName}` : ''}
                </Text>
              </View>
              {canEdit ? (
                <TouchableOpacity
                  hitSlop={10}
                  onPress={() =>
                    Alert.alert('Remove this sale?', 'It is also removed from Received Funds, and the crop goes back to Sell Awaiting.', [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Remove', style: 'destructive', onPress: () => run(() => removeCropSale(crop, s, profile)) },
                    ])
                  }
                >
                  <Ionicons name="trash-outline" size={18} color={colors.danger} />
                </TouchableOpacity>
              ) : null}
            </View>
          ))}

        {canSell && awaiting ? (
          showSaleForm ? (
            <View style={{ marginTop: 12 }}>
              <SaleFields v={newSale} set={setNewSale} unit={p.unit} maxQty={p.harvestQty ? p.remaining : ''} />
              <View style={ui.row}>
                <Button small title="Save sale" icon="checkmark" loading={busy} onPress={saveSale} style={{ marginRight: 8 }} />
                <Button small variant="outline" title="Cancel" onPress={() => setShowSaleForm(false)} />
              </View>
            </View>
          ) : (
            <Button icon="cash-outline" title={p.sales.length ? 'Sell more' : 'Sell Crop'} onPress={() => setShowSaleForm(true)} style={{ marginTop: 12 }} />
          )
        ) : null}
        {canEdit && awaiting && p.sales.length && !showSaleForm ? (
          <TouchableOpacity
            onPress={() =>
              Alert.alert('Mark as fully sold?', p.remaining ? `${p.remaining} ${p.unit} is still in stock and will not be sold.` : '', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Mark sold', onPress: () => run(() => setCropSold(crop, profile, true)) },
              ])
            }
            style={{ marginTop: 10 }}
          >
            <Text style={{ color: colors.primary, fontSize: 13 }}>Nothing more to sell? Mark as fully sold</Text>
          </TouchableOpacity>
        ) : null}
        {canEdit && stage === 'sold' ? (
          <TouchableOpacity onPress={() => run(() => setCropSold(crop, profile, false))} style={{ marginTop: 10 }}>
            <Text style={{ color: colors.primary, fontSize: 13 }}>Reopen for sale</Text>
          </TouchableOpacity>
        ) : null}
      </Card>
    </>
  );
}
