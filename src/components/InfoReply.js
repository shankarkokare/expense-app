import React, { useState } from 'react';
import { Alert } from 'react-native';
import { Text } from '../i18n/Text';
import { resubmitExpense, cancelExpense } from '../services/db';
import { Card, Title, Input, Button } from './ui';
import { colors } from '../theme';

// Requester answers the admin's question, optionally fixes details, and resubmits
export default function InfoReply({ expense: e, profile }) {
  const [reply, setReply] = useState('');
  const [title, setTitle] = useState(e.title);
  const [amount, setAmount] = useState(String(e.amount));
  const [description, setDescription] = useState(e.description || '');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!reply.trim()) return Alert.alert('Reply', 'Write the information the admin asked for.');
    if (!title.trim()) return Alert.alert('Title', 'Title cannot be empty.');
    if (!(Number(amount) > 0)) return Alert.alert('Amount', 'Enter a valid amount.');
    setBusy(true);
    try {
      await resubmitExpense(e.id, profile, { reply, title, amount, description }, e);
      Alert.alert('Sent', 'Your reply has been sent and the request is back with the admin.');
    } catch (err) {
      Alert.alert('Error', err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ padding: 18 }}>
      <Title style={{ marginTop: 0 }}>Reply to admin</Title>
      <Input label="Your reply *" value={reply} onChangeText={setReply} multiline placeholder="Answer the admin's question" />
      <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 10 }}>
        You can also correct the details below, and attach a bill under "Bills & receipts".
      </Text>
      <Input label="Title" value={title} onChangeText={setTitle} />
      <Input label="Amount (₹)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
      <Input label="Details" value={description} onChangeText={setDescription} multiline />
      <Button title="Send Reply & Resubmit" icon="send" loading={busy} onPress={submit} />
      <Button
        title="Cancel Request"
        variant="outline"
        disabled={busy}
        style={{ marginTop: 10 }}
        onPress={() =>
          Alert.alert('Cancel this request?', '', [
            { text: 'No', style: 'cancel' },
            { text: 'Yes, cancel', style: 'destructive', onPress: () => cancelExpense(e, profile).catch((err) => Alert.alert('Error', err.message)) },
          ])
        }
      />
    </Card>
  );
}
