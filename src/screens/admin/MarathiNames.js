// Admin: Marathi for the names people type (expense titles, items, events, dropdown items).
// Names whose every word is in the built-in word list translate by themselves; the rest are filled here.
import React, { useMemo, useState } from 'react';
import { View, Alert, TouchableOpacity, Text as RNText } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useExpenses, useEvents, useMasterItems, useTranslations, useFarms, useCrops } from '../../hooks';
import { saveTranslation, removeTranslation } from '../../services/db';
import { Screen, Card, Input, Button, Chips, Loader, Empty } from '../../components/ui';
import { colors } from '../../theme';
import { wordByWord, latinToDev } from '../../i18n';
import MR from '../../i18n/mr';

// lists that hold people / shop / share names: never translated
const SKIP_LISTS = ['person', 'child', 'shareHolder', 'shareName', 'goldVendor'];

export default function MarathiNames() {
  const { profile } = useAuth();
  const expenses = useExpenses(profile);
  const events = useEvents(profile);
  const masters = useMasterItems();
  const tr = useTranslations();
  const farms = useFarms();
  const crops = useCrops();
  const [filter, setFilter] = useState('todo');
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState({});
  const [busy, setBusy] = useState(null);

  const custom = (tr && tr.map) || {};
  const names = useMemo(() => {
    const m = new Map();
    const add = (n, where) => {
      const t = String(n || '').replace(/\s+/g, ' ').trim();
      if (!t || !/[A-Za-z]/.test(t) || t.length > 60) return;
      const k = t.toLowerCase();
      if (!m.has(k)) m.set(k, { name: t, where: new Set(), count: 0 });
      const x = m.get(k);
      x.where.add(where);
      x.count += 1;
    };
    (expenses || []).forEach((e) => {
      add(e.title, 'Expense');
      (e.items || []).forEach((i) => add(i.itemName, 'Item'));
    });
    (events || []).forEach((e) => add(e.name, 'Event'));
    (masters || []).filter((x) => !SKIP_LISTS.includes(x.list)).forEach((x) => add(x.name, 'Dropdown'));
    (farms || []).forEach((x) => add(x.name, 'Farm'));
    (crops || []).forEach((x) => add(x.cropName, 'Crop'));
    return [...m.entries()].map(([k, x]) => {
      const place = x.where.has('Farm');
      const auto = MR[x.name] || wordByWord(x.name) || (place ? latinToDev(x.name) : null);
      return { key: k, ...x, where: [...x.where].join(', '), auto, mine: custom[k] || '' };
    });
  }, [expenses, events, masters, tr, farms, crops]);

  if (!expenses || !events || !masters || tr === null) return <Loader />;
  const todo = names.filter((n) => !n.mine && !n.auto);
  const list = (filter === 'todo' ? todo : filter === 'auto' ? names.filter((n) => !n.mine && n.auto) : names.filter((n) => n.mine))
    .filter((n) => !q || n.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const save = async (n) => {
    const v = (edit[n.key] ?? '').trim();
    if (!v) return Alert.alert('Marathi name', 'Type the Marathi name.');
    setBusy(n.key);
    try {
      await saveTranslation(profile, n.name, v);
      setEdit((s) => ({ ...s, [n.key]: undefined }));
    } catch (e) {
      Alert.alert('Could not save', e.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen>
      <Text style={{ color: colors.muted, marginBottom: 10 }}>
        Names people type (expenses, items, events, dropdown items) are shown in Marathi to Marathi users and in Marathi reports. Common words translate by themselves; type the Marathi for the rest. Shop and people names stay as typed.
      </Text>
      <Chips
        options={[
          { key: 'todo', label: `To translate (${todo.length})` },
          { key: 'auto', label: 'Automatic' },
          { key: 'mine', label: `Typed (${names.filter((n) => n.mine).length})` },
        ]}
        value={filter}
        onChange={setFilter}
      />
      <Input value={q} onChangeText={setQ} placeholder="Search" />
      {list.length === 0 ? <Empty text={filter === 'todo' ? 'Every name has a Marathi name.' : 'Nothing here.'} /> : null}
      {list.slice(0, 150).map((n) => {
        const val = edit[n.key] ?? n.mine;
        const changed = (edit[n.key] ?? n.mine) !== n.mine;
        return (
          <Card key={n.key} style={{ padding: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <RNText style={{ fontWeight: '800', color: colors.text, fontSize: 15 }}>{n.name}</RNText>
                <RNText style={{ color: colors.muted, fontSize: 11 }}>
                  {n.where} · used {n.count}×{n.auto && !n.mine ? `  ·  automatic: ${n.auto}` : ''}
                </RNText>
              </View>
              {n.mine ? (
                <TouchableOpacity onPress={() => removeTranslation(n.name).catch((e) => Alert.alert('Could not change', e.message))} hitSlop={10}>
                  <Ionicons name="trash-outline" size={18} color={colors.danger} />
                </TouchableOpacity>
              ) : null}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Input value={val} onChangeText={(v) => setEdit((s) => ({ ...s, [n.key]: v }))} placeholder={n.auto || 'मराठी नाव'} style={{ marginBottom: 0 }} />
              </View>
              <Button small title="Save" icon="checkmark" disabled={!changed && !!n.mine} loading={busy === n.key} onPress={() => save(n)} style={{ marginBottom: 14 }} />
            </View>
          </Card>
        );
      })}
      {list.length > 150 ? <Text style={{ color: colors.muted, textAlign: 'center' }}>Search to see more.</Text> : null}
    </Screen>
  );
}
