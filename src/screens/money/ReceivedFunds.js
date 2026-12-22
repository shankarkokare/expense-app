import React, { useState } from 'react';
import { View, Alert, TouchableOpacity } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useMoneyEntries, useFundUses, useMasterItems, useReceivedFunds, useCrops } from '../../hooks';
import { addMoneyEntry, deleteMoneyEntry, addCropSale } from '../../services/db';
import { SaleFields, blankSale, saleError, saleToSave } from '../../components/HarvestPanel';
import { isSellAwaiting, saleSummary } from '../../utils/cropSales';
import { Card, Chips, Button, Title, Input, Empty, Loader, Label, Grid, styles as ui } from '../../components/ui';
import Select from '../../components/Select';
import DateField from '../../components/DateField';
import { colors, FUND_TYPES_DEFAULT, MONTHS, CATEGORIES } from '../../theme';
import { money, fmtDate, todayISO, isISODate } from '../../utils/format';
import { PAY_MODES, sortEntries, receivedBalances, receivedSummary, receivedTitle, isIncome, isBorrowedFund } from '../../utils/moneyBooks';
import PdfButton from '../../components/PdfButton';
import { receivedDoc } from '../../utils/moneyPdf';

const COLOR = '#00897B';
const thisYear = new Date().getFullYear();
const YEARS = [thisYear + 1, thisYear, thisYear - 1, thisYear - 2, thisYear - 3].map((y) => ({ key: String(y), label: String(y) }));
const blank = () => ({ fundType: null, party: '', amount: '', date: todayISO(), mode: 'Bank transfer', note: '', company: '', month: MONTHS[new Date().getMonth()], year: String(thisYear) });
const TYPE_ICON = { crop: 'leaf-outline', salary: 'briefcase-outline', loan: 'cash-outline', loanrepay: 'return-down-back-outline' };

function Tile({ label, value, color, sub }) {
  return (
    <Card style={{ borderLeftWidth: 4, borderLeftColor: color }}>
      <Text style={{ color: colors.muted, fontWeight: '600', fontSize: 13 }}>{label}</Text>
      <Text style={{ fontSize: 17, fontWeight: '700', color, marginTop: 4 }}>{value}</Text>
      {sub ? <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>{sub}</Text> : null}
    </Card>
  );
}

// Received funds (admin): money that came in (salary, crop sales, new loans…) and where each one was used:
// personal-expense payments and expenses that chose it as their source of funds
export default function ReceivedFunds({ profile }) {
  const navigation = useNavigation();
  const allReceived = useReceivedFunds(profile);
  const received = allReceived ? allReceived.filter(isIncome) : null;
  const borrowed = allReceived ? allReceived.filter(isBorrowedFund) : [];
  const payments = useMoneyEntries(profile, 'personal');
  const uses = useFundUses();
  const masters = useMasterItems();
  const crops = useCrops();
  const [cropId, setCropId] = useState(null); // Crop: which crop waiting to be sold
  const [sale, setSale] = useState(blankSale());
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState(blank());
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(null);
  const [typeFilter, setTypeFilter] = useState('all');
  if (!received || !payments || !uses || !masters || !crops) return <Loader />;

  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v }));
  const typeOptions = [
    ...FUND_TYPES_DEFAULT,
    ...masters
      .filter((m) => m.list === 'fundType' && m.active !== false)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((m) => ({ key: m.id, label: m.name, icon: 'wallet-outline' })),
    { key: '__other', label: 'Other', icon: 'create-outline' },
  ];
  const typeLabel = (k) => (typeOptions.find((t) => t.key === k) || {}).label || '';
  const isSalary = f.fundType === 'salary';
  const isCrop = f.fundType === 'crop';
  // Crops harvested and waiting to be sold
  const awaitingCrops = crops.filter(isSellAwaiting).sort((a, b) => (a.harvestedOn || '').localeCompare(b.harvestedOn || ''));
  const crop = isCrop ? awaitingCrops.find((c) => c.id === cropId) || null : null;
  const cropStock = crop ? saleSummary(crop) : null;
  const resetForm = () => {
    setF(blank());
    setCropId(null);
    setSale(blankSale());
    setAdding(false);
  };

  // Crop money = selling a crop: recorded on the crop and added here automatically
  const saveCropSale = async () => {
    if (!crop) return Alert.alert('Crop', 'Choose the crop that was sold.');
    const left = cropStock.harvestQty ? cropStock.remaining : null;
    const err = saleError(sale, left);
    if (err) return Alert.alert('Sale', err);
    const s = { ...saleToSave(sale, cropStock.unit, left), note: f.note };
    setBusy(true);
    try {
      const status = await addCropSale(crop, profile, s);
      resetForm();
      Alert.alert('Saved', `${money(s.amount)} from ${crop.cropName} added.${status === 'sold' ? ' The crop is marked as sold.' : ''}`);
    } catch (e) {
      Alert.alert('Error', e.message);
    } finally {
      setBusy(false);
    }
  };

  const s = receivedSummary(received, payments, uses);
  const bal = receivedBalances(received, payments, uses);
  const types = [...new Set(received.map((r) => r.fundTypeLabel).filter(Boolean))];
  const list = sortEntries(received).filter((r) => typeFilter === 'all' || r.fundTypeLabel === typeFilter);

  const save = async () => {
    if (!f.fundType) return Alert.alert('Type', 'Choose what the money is (Crop, Salary…).');
    if (isCrop) return saveCropSale();
    if (isSalary && !f.company.trim()) return Alert.alert('Company', 'Enter the company that paid the salary.');
    if (!(Number(f.amount) > 0)) return Alert.alert('Amount', 'Enter the amount received.');
    if (!isISODate(f.date)) return Alert.alert('Date', 'Choose a date.');
    setBusy(true);
    try {
      await addMoneyEntry(profile, 'received', {
        direction: 'in',
        amount: f.amount,
        date: f.date,
        party: isSalary ? f.company.trim() : f.party,
        mode: f.mode,
        note: f.note,
        fundType: f.fundType === '__other' ? 'other' : f.fundType,
        fundTypeLabel: f.fundType === '__other' ? 'Other' : typeLabel(f.fundType),
        ...(isSalary ? { company: f.company.trim(), month: f.month, year: f.year } : {}),
      });
      setF(blank());
      setAdding(false);
    } catch (e) {
      Alert.alert('Error', e.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = (r) => {
    const linked = payments.filter((p) => p.receivedId === r.id).length + uses.filter((u) => u.receivedId === r.id).length;
    const auto = r.source === 'crop' ? '\nIt was added from a crop sale; remove the sale on the crop to stop it coming back.' : r.source === 'loan' ? '\nIt was added from a new loan.' : r.source === 'loanpay' ? '\nIt was added from a loan repayment; the payment on the loan is not removed.' : '';
    Alert.alert(
      'Delete this received entry?',
      `${money(r.amount)} · ${fmtDate(r.date)}${linked ? `\n${linked} payment(s)/expense(s) are linked to it; they stay but will show as not linked.` : ''}${auto}`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => deleteMoneyEntry(r.id).catch((x) => Alert.alert('Error', x.message)) },
      ]
    );
  };

  return (
    <View>
      <Grid
        items={[
          { label: 'Total received', value: money(s.total), color: COLOR, sub: `${received.length} entr${received.length === 1 ? 'y' : 'ies'}` },
          { label: 'Used', value: money(s.used), color: '#C2185B', sub: 'Expenses & personal payments' },
          { label: 'Balance', value: money(s.balance), color: s.balance >= 0 ? colors.primary : colors.danger, sub: s.balance < 0 ? 'More used than received' : 'Not yet used' },
        ]}
        keyExtractor={(t) => t.label}
        renderItem={(t) => <Tile {...t} />}
      />
      {borrowed.length ? (() => {
        const bs = receivedSummary(borrowed, payments, uses);
        return (
          <TouchableOpacity activeOpacity={0.85} onPress={() => navigation.navigate('MoneySection', { section: 'borrowed' })}>
            <Card style={{ backgroundColor: '#FFF8E1', flexDirection: 'row', alignItems: 'center' }}>
              <Ionicons name="hand-left-outline" size={22} color="#E65100" style={{ marginRight: 10 }} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: '#E65100', fontWeight: '800' }}>Borrowed money (not income): {money(bs.total)}</Text>
                <Text style={{ color: colors.muted, fontSize: 12 }}>{money(bs.balance)} still available to pay expenses from · {borrowed.length} loan{borrowed.length === 1 ? '' : 's'}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Card>
          </TouchableOpacity>
        );
      })() : null}

      {adding ? (
        <Card style={{ padding: 16 }}>
          <Title style={{ marginTop: 0 }}>Funds received</Title>
          <Select label="Type *" value={f.fundType} options={typeOptions} onChange={set('fundType')} placeholder="Crop, Salary…" />
          {isSalary ? (
            <>
              <Input label="Company *" value={f.company} onChangeText={set('company')} placeholder="e.g. Infosys" />
              <View style={ui.row}>
                <View style={{ flex: 1, marginRight: 6 }}>
                  <Select label="Month" value={f.month} options={MONTHS.map((m) => ({ key: m, label: m }))} onChange={set('month')} />
                </View>
                <View style={{ flex: 1 }}>
                  <Select label="Year" value={f.year} options={YEARS} onChange={set('year')} />
                </View>
              </View>
            </>
          ) : isCrop ? (
            <>
              <Select
                label="Crop sold *"
                value={cropId}
                options={awaitingCrops.map((c) => {
                  const st = saleSummary(c);
                  return { key: c.id, label: `${c.cropName}${c.variety ? ' · ' + c.variety : ''}`, sub: `${c.farmName} (${c.farmCode})${st.harvestQty ? ` · ${st.remaining} ${st.unit} in stock` : ''}`, icon: 'leaf-outline' };
                })}
                onChange={(k) => {
                  setCropId(k);
                  setSale(blankSale(f.date));
                }}
                placeholder="Choose a crop waiting to be sold"
                emptyText="No crops are waiting to be sold. Harvest a crop first (Farms → crop → Harvest)."
              />
              {crop ? <SaleFields v={sale} set={setSale} unit={cropStock.unit} maxQty={cropStock.harvestQty ? cropStock.remaining : ''} /> : null}
            </>
          ) : (
            <Input label="Received from" value={f.party} onChangeText={set('party')} placeholder={f.fundType === 'crop' ? 'e.g. Buyer / trader name' : 'e.g. Ramesh'} />
          )}
          {!isCrop ? (
            <>
              <Input label="Amount (₹) *" value={f.amount} onChangeText={set('amount')} keyboardType="decimal-pad" placeholder="e.g. 50000" />
              <DateField label="Date received" value={f.date} onChange={set('date')} />
              <Label>Received by</Label>
              <Chips options={PAY_MODES.map((m) => ({ key: m, label: m }))} value={f.mode} onChange={set('mode')} scroll={false} />
            </>
          ) : null}
          <Input label="Note" value={f.note} onChangeText={set('note')} placeholder="optional" />
          <View style={ui.row}>
            <Button title="Save" icon="checkmark" loading={busy} onPress={save} style={{ flex: 1, marginRight: 8 }} />
            <Button title="Cancel" variant="outline" onPress={resetForm} style={{ flex: 1 }} />
          </View>
        </Card>
      ) : (
        <>
          <Button title="Add Received Funds" icon="add" onPress={() => setAdding(true)} style={{ marginBottom: 10 }} />
          {received.length ? <PdfButton build={() => receivedDoc(received, bal)} preparedBy={profile.name} /> : null}
        </>
      )}
      <Text style={{ color: colors.muted, fontSize: 12, marginBottom: 8 }}>Crop sales, new loans and money received back on lent loans are added here automatically. Choosing Crop sells a crop that is waiting to be sold. Tap an entry to see where it was used.</Text>

      <Title>Received ({list.length})</Title>
      {types.length > 1 ? <Chips options={[{ key: 'all', label: 'All' }, ...types.map((t) => ({ key: t, label: t }))]} value={typeFilter} onChange={setTypeFilter} /> : null}
      {list.length === 0 ? (
        <Empty icon="wallet-outline" text="No received funds yet." />
      ) : (
        list.map((r) => {
          const linkedPay = sortEntries(payments.filter((p) => p.receivedId === r.id));
          const linkedExp = uses.filter((u) => u.receivedId === r.id).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
          const anyLinked = linkedPay.length + linkedExp.length;
          const left = bal[r.id];
          return (
            <Card key={r.id} onPress={() => setOpen(open === r.id ? null : r.id)}>
              <View style={ui.row}>
                <Ionicons name={TYPE_ICON[r.fundType] || 'arrow-down-circle-outline'} size={22} color={COLOR} style={{ marginRight: 10 }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '700', color: colors.text }}>
                    {money(r.amount)}
                    <Text style={{ color: colors.muted, fontWeight: '400' }}>{`  ${receivedTitle(r)}`}</Text>
                  </Text>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>
                    {fmtDate(r.date)}
                    {r.mode ? ` · ${r.mode}` : ''}
                    {r.payRef ? ` · UTR ${r.payRef}` : ''}
                    {r.note ? ` · ${r.note}` : ''}
                  </Text>
                  <Text style={{ color: left > 0 ? colors.primary : left < 0 ? colors.danger : colors.muted, fontSize: 13, fontWeight: '600', marginTop: 2 }}>
                    {anyLinked ? `Used ${money(r.amount - left)} · ` : ''}
                    {left > 0 ? `${money(left)} left` : left < 0 ? `Over by ${money(-left)}` : 'Fully used'}
                  </Text>
                </View>
                <Ionicons name={open === r.id ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} style={{ marginRight: 12 }} />
                <TouchableOpacity onPress={() => remove(r)} hitSlop={10}>
                  <Ionicons name="trash-outline" size={18} color={colors.danger} />
                </TouchableOpacity>
              </View>
              {open === r.id ? (
                <View style={{ marginTop: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 6 }}>
                  <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '700', marginBottom: 4 }}>WHERE IT WAS USED</Text>
                  {r.loanId ? (
                    <TouchableOpacity onPress={() => navigation.navigate('LoanDetail', { id: r.loanId })}>
                      <Text style={{ color: colors.info, fontSize: 13, marginBottom: 4 }}>Open the loan →</Text>
                    </TouchableOpacity>
                  ) : null}
                  {!anyLinked ? (
                    <Text style={{ color: colors.muted, fontSize: 13 }}>Not used yet. Choose it as the source of funds when paying an expense, or under "Paid from received funds" in Pocket Money.</Text>
                  ) : null}
                  {linkedExp.map((u) => (
                    <TouchableOpacity key={u.id} onPress={() => navigation.navigate('ExpenseDetail', { id: u.expenseId })} style={[ui.row, { paddingVertical: 4 }]}>
                      <Ionicons name={(CATEGORIES.find((c) => c.key === u.expenseCategory) || {}).icon || 'receipt-outline'} size={15} color={colors.primary} style={{ marginRight: 6 }} />
                      <Text style={{ color: colors.text, fontSize: 13, flex: 1 }}>
                        {fmtDate(u.date)} · {u.expenseTitle}
                        {u.eventName ? ` · ${u.eventName}` : ''}
                      </Text>
                      <Text style={{ color: colors.text, fontSize: 13, fontWeight: '600', marginRight: 4 }}>{money(u.amount)}</Text>
                      <Ionicons name="chevron-forward" size={14} color={colors.muted} />
                    </TouchableOpacity>
                  ))}
                  {linkedPay.map((p) => (
                    <View key={p.id} style={[ui.row, { paddingVertical: 4 }]}>
                      <Ionicons name="person-outline" size={15} color="#C2185B" style={{ marginRight: 6 }} />
                      <Text style={{ color: colors.text, fontSize: 13, flex: 1 }}>
                        {fmtDate(p.date)} · Pocket money: {p.party}
                        {p.note ? ` · ${p.note}` : ''}
                      </Text>
                      <Text style={{ color: colors.text, fontSize: 13, fontWeight: '600' }}>{money(p.amount)}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </Card>
          );
        })
      )}
    </View>
  );
}
