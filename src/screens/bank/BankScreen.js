import React, { useCallback, useState } from 'react';
import { View, Switch, Alert } from 'react-native';
import { Text } from '../../i18n/Text';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useBankTxns } from '../../hooks';
import { createBankTxn } from '../../services/db';
import {
  smsSupported,
  isAndroid,
  hasSmsPermission,
  requestSmsPermission,
  syncBankSms,
  getSyncInfo,
  setAutoSync,
} from '../../services/sms';
import { parseBankSms } from '../../utils/bankSms';
import { Screen, Grid, Card, Chips, Input, Button, Title, Empty, Loader, styles as ui } from '../../components/ui';
import BankTxnCard from '../../components/BankTxnCard';
import { colors } from '../../theme';
import { money, fmtDateTime } from '../../utils/format';

const FILTERS = [
  { key: 'pending', label: 'Awaiting Admin' },
  { key: 'approved', label: 'Added' },
  { key: 'linked', label: 'Linked' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'all', label: 'All' },
];

// SMS sync card (Android) or explanation (iPhone / Expo Go)
function SyncCard({ profile }) {
  const [perm, setPerm] = useState(false);
  const [info, setInfo] = useState({ lastSyncedAt: null, auto: true });
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setPerm(await hasSmsPermission());
    setInfo(await getSyncInfo(profile.id));
  }, [profile.id]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  if (!smsSupported) {
    return (
      <Card style={{ backgroundColor: '#FFF8E1', borderColor: '#FFE082' }}>
        <View style={ui.row}>
          <Ionicons name="information-circle-outline" size={20} color={colors.warning} style={{ marginRight: 6 }} />
          <Text style={{ fontWeight: '700', color: colors.text }}>Automatic SMS reading</Text>
        </View>
        <Text style={{ color: colors.text, marginTop: 6, lineHeight: 20 }}>
          {isAndroid
            ? 'Available in the installed Android app (not in Expo Go). Until then, paste bank messages below.'
            : "iPhone doesn't allow apps to read SMS. Copy a bank message and paste it below. It takes 5 seconds."}
        </Text>
      </Card>
    );
  }

  const sync = async () => {
    setBusy(true);
    try {
      if (!perm && !(await requestSmsPermission())) {
        Alert.alert('Permission needed', 'Allow SMS access to read bank messages automatically.');
        return;
      }
      const r = await syncBankSms(profile);
      Alert.alert(
        'Sync complete',
        r.added
          ? `${r.added} new bank payment${r.added === 1 ? '' : 's'} sent to the admin for approval.`
          : `No new bank payments found (${r.scanned} message${r.scanned === 1 ? '' : 's'} checked).`
      );
    } catch (e) {
      Alert.alert('Sync failed', e.message);
    } finally {
      setBusy(false);
      refresh();
    }
  };

  return (
    <Card>
      <View style={[ui.row, { marginBottom: 6 }]}>
        <Ionicons name="chatbox-ellipses-outline" size={20} color={colors.primary} style={{ marginRight: 6 }} />
        <Text style={{ fontWeight: '700', color: colors.text, flex: 1 }}>Bank SMS</Text>
        <Text style={{ color: perm ? colors.primary : colors.warning, fontSize: 13, fontWeight: '600' }}>
          {perm ? 'Connected' : 'Not allowed yet'}
        </Text>
      </View>
      <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 19 }}>
        Debit alerts from your banks are read on this phone and sent to the admin for approval. Other messages are never uploaded.
        {info.lastSyncedAt ? `\nLast synced ${fmtDateTime(info.lastSyncedAt)}` : '\nFirst sync looks back 30 days.'}
      </Text>
      <View style={[ui.row, { justifyContent: 'space-between', marginVertical: 10 }]}>
        <Text style={{ color: colors.text }}>Sync automatically when app opens</Text>
        <Switch
          value={info.auto}
          onValueChange={async (v) => {
            await setAutoSync(profile.id, v);
            refresh();
          }}
          trackColor={{ true: colors.primary }}
        />
      </View>
      <Button title={perm ? 'Sync Now' : 'Allow & Sync Bank SMS'} icon="sync" loading={busy} onPress={sync} />
    </Card>
  );
}

// Paste one or more bank messages (works on every platform)
function PasteCard({ profile }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  // Several pasted messages: split on blank lines
  const parsed = text
    .split(/\n\s*\n/)
    .map((m) => m.trim())
    .filter(Boolean)
    .map((m) => parseBankSms(m, '', Date.now()));
  const valid = parsed.filter(Boolean);

  const submit = async () => {
    setBusy(true);
    try {
      let added = 0;
      for (const t of valid) if (await createBankTxn(profile, t, 'paste')) added += 1;
      setText('');
      Alert.alert(
        'Sent',
        added === valid.length
          ? `${added} payment${added === 1 ? '' : 's'} sent to the admin for approval.`
          : `${added} sent. ${valid.length - added} were already imported.`
      );
    } catch (e) {
      Alert.alert('Error', e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Text style={{ fontWeight: '700', color: colors.text, marginBottom: 8 }}>Paste bank SMS</Text>
      <Input
        value={text}
        onChangeText={setText}
        multiline
        placeholder={'e.g. Rs.500.00 debited from A/c XX1234 on 05Dec26 to VPA shop@okaxis…\n\n(Leave a blank line between messages to add several)'}
        style={{ minHeight: 100 }}
      />
      {text.trim() ? (
        valid.length ? (
          <View style={{ marginBottom: 10 }}>
            {valid.map((t) => (
              <Text key={t.hash} style={{ color: colors.primaryDark }}>
                ✓ {money(t.amount)} · {t.merchant} · {t.bank}
              </Text>
            ))}
            {parsed.length > valid.length ? (
              <Text style={{ color: colors.warning, marginTop: 4 }}>{parsed.length - valid.length} message(s) aren't bank debits and will be skipped.</Text>
            ) : null}
          </View>
        ) : (
          <Text style={{ color: colors.danger, marginBottom: 10 }}>This doesn't look like a bank debit message.</Text>
        )
      ) : null}
      <Button title="Send to Admin" icon="send" disabled={!valid.length} loading={busy} onPress={submit} />
    </Card>
  );
}

export default function BankScreen({ navigation }) {
  const { profile } = useAuth();
  const txns = useBankTxns(profile);
  const isAdmin = profile.role === 'admin';
  const [filter, setFilter] = useState('pending');
  if (!txns) return <Loader />;

  const list = txns.filter((t) => filter === 'all' || t.status === filter);
  const pendingTotal = txns.filter((t) => t.status === 'pending').reduce((s, t) => s + t.amount, 0);

  return (
    <Screen>
      <Grid
        items={[<SyncCard key="s" profile={profile} />, <PasteCard key="p" profile={profile} />]}
        keyExtractor={(x) => x.key}
        renderItem={(x) => x}
      />

      <Title>{isAdmin ? 'Bank transactions to review' : 'My bank transactions'}</Title>
      {pendingTotal > 0 ? (
        <Text style={{ color: colors.muted, marginBottom: 8 }}>
          {txns.filter((t) => t.status === 'pending').length} awaiting approval · {money(pendingTotal)}
        </Text>
      ) : null}
      <Chips options={FILTERS} value={filter} onChange={setFilter} />
      {list.length === 0 ? (
        <Empty icon="card-outline" text={filter === 'pending' ? 'Nothing waiting for approval.' : 'No transactions here.'} />
      ) : (
        <Grid
          items={list}
          keyExtractor={(t) => t.id}
          renderItem={(t) => <BankTxnCard txn={t} showBy={isAdmin} onPress={() => navigation.navigate('BankTxnReview', { id: t.id })} />}
        />
      )}
    </Screen>
  );
}
