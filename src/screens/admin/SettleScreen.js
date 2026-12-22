import React, { useEffect, useState } from 'react';
import { View, TouchableOpacity, Alert } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useExpenses } from '../../hooks';
import { createSettlement, createSettlementsBatch } from '../../services/db';
import { Screen, Card, Chips, Input, Button, Label, Title, Loader, Empty, styles as ui } from '../../components/ui';
import { colors, PAYMENT_MODES } from '../../theme';
import { money, fmtDate, catLabel, spentAmount, expTitle } from '../../utils/format';

export default function SettleScreen({ route, navigation }) {
  // no supervisor → batch settlement: every supervisor's paid expenses on one screen
  const { supervisorId, supervisorName } = route.params || {};
  const all = !supervisorId;
  const { profile } = useAuth();
  const expenses = useExpenses(profile);
  const [selected, setSelected] = useState(null);
  const [mode, setMode] = useState('UPI');
  const [ref, setRef] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const items = (expenses || []).filter((e) => e.status === 'processed' && (all || e.supervisorId === supervisorId));

  useEffect(() => {
    if (expenses && selected === null) setSelected(new Set(items.map((i) => i.id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expenses]);

  if (!expenses || selected === null) return <Loader />;
  if (!items.length) return <Screen><Empty icon="checkmark-done-outline" text={all ? 'Nothing left to settle.' : 'Nothing left to settle for this supervisor.'} /></Screen>;

  const chosen = items.filter((i) => selected.has(i.id));
  const total = chosen.reduce((s, e) => s + spentAmount(e), 0);
  const sups = [...new Set(chosen.map((e) => e.supervisorId))];
  const allOn = chosen.length === items.length;
  const toggleAll = () => setSelected(new Set(allOn ? [] : items.map((i) => i.id)));
  const toggle = (id) => {
    const n = new Set(selected);
    n.has(id) ? n.delete(id) : n.add(id);
    setSelected(n);
  };

  const submit = () => {
    if (!chosen.length) return Alert.alert('Select expenses', 'Choose at least one expense to settle.');
    if (chosen.length > 400) return Alert.alert('Too many', 'Settle at most 400 expenses at a time.');
    const to = all ? (sups.length === 1 ? chosen[0].supervisorName : `${sups.length} supervisors`) : supervisorName;
    Alert.alert('Record settlement?', `Pay ${money(total)} to ${to} by ${mode}.${all && sups.length > 1 ? ' One settlement is recorded for each supervisor.' : ''}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Confirm',
        onPress: async () => {
          setBusy(true);
          try {
            if (all) await createSettlementsBatch(profile, chosen, { mode, ref, note });
            else await createSettlement(profile, { id: supervisorId, name: supervisorName }, chosen, { mode, ref, note });
            navigation.goBack();
          } catch (e) {
            Alert.alert('Error', e.message);
            setBusy(false);
          }
        },
      },
    ]);
  };

  return (
    <Screen narrow>
      <View style={[ui.row, { justifyContent: 'space-between' }]}>
        <Title>{all ? `Paid by supervisors (${items.length})` : `Paid by ${supervisorName}`}</Title>
        <TouchableOpacity onPress={toggleAll} style={ui.row} hitSlop={10}>
          <Ionicons name={allOn ? 'checkbox' : 'square-outline'} size={22} color={colors.primary} style={{ marginRight: 6 }} />
          <Text style={{ color: colors.primary, fontWeight: '700' }}>{allOn ? 'Clear all' : 'Select all'}</Text>
        </TouchableOpacity>
      </View>
      {items.map((e) => {
        const on = selected.has(e.id);
        return (
          <TouchableOpacity key={e.id} onPress={() => toggle(e.id)} activeOpacity={0.7}>
            <Card style={[ui.row, on && { borderColor: colors.primary }]}>
              <Ionicons name={on ? 'checkbox' : 'square-outline'} size={24} color={on ? colors.primary : colors.muted} style={{ marginRight: 10 }} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: colors.text }}>{expTitle(e)}</Text>
                <Text style={{ color: colors.muted, fontSize: 13 }}>
                  {all ? `${e.supervisorName} · ` : ''}
                  {catLabel(e)} · {e.vendorName} · {fmtDate(e.processedAt)} · {e.paymentMode}
                </Text>
              </View>
              <Text style={{ fontWeight: '700', color: colors.text }}>{money(spentAmount(e))}</Text>
            </Card>
          </TouchableOpacity>
        );
      })}

      <Card style={{ padding: 18 }}>
        <View style={[ui.row, { justifyContent: 'space-between', marginBottom: 14 }]}>
          <Text style={{ fontSize: 16, color: colors.text }}>
            Settlement amount{'\n'}
            <Text style={{ color: colors.muted, fontSize: 13 }}>
              {chosen.length} expense{chosen.length === 1 ? '' : 's'}
              {all && sups.length > 1 ? ` · ${sups.length} supervisors` : ''}
            </Text>
          </Text>
          <Text style={{ fontSize: 20, fontWeight: '800', color: colors.primary }}>{money(total)}</Text>
        </View>
        <Label>Paid to supervisor by</Label>
        <Chips options={PAYMENT_MODES.map((m) => ({ key: m, label: m }))} value={mode} onChange={setMode} scroll={false} />
        <Input label="Transaction / reference no." value={ref} onChangeText={setRef} />
        <Input label="Note" value={note} onChangeText={setNote} multiline />
        <Button title="Record Settlement" icon="swap-horizontal" onPress={submit} loading={busy} />
      </Card>
    </Screen>
  );
}
