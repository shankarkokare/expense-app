import React, { useEffect, useState } from 'react';
import { Modal, View, ScrollView, TouchableOpacity } from 'react-native';
import { Text } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReminders } from '../hooks';
import { completeReminder } from '../services/db';
import { isAssistantVisible, onAssistantVisible } from '../services/voice';
import { navigateTo } from '../navigation/navRef';
import { colors } from '../theme';
import { todayISO } from '../utils/format';
import { dueText } from '../screens/common/RemindersScreen';

// When the app opens: reminders due today or overdue (for me), once per opening
export default function ReminderAlert({ profile }) {
  const reminders = useReminders(profile);
  const insets = useSafeAreaInsets();
  const [shown, setShown] = useState(false);
  const [closed, setClosed] = useState(false);
  const [assistant, setAssistant] = useState(isAssistantVisible());
  useEffect(() => onAssistantVisible(setAssistant), []);

  const due = (reminders || [])
    .filter((r) => r.forUid === profile.id && r.status !== 'done' && r.date <= todayISO())
    .sort((a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99')));

  // wait a moment after opening (the voice assistant may start first)
  useEffect(() => {
    if (!reminders || shown) return undefined;
    const t = setTimeout(() => setShown(true), 2500);
    return () => clearTimeout(t);
  }, [reminders, shown]);

  const visible = shown && !closed && !assistant && due.length > 0;
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => setClosed(true)}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(10,30,22,0.35)' }}>
        <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 26, borderTopRightRadius: 26, maxHeight: '80%', overflow: 'hidden' }}>
          <View style={{ backgroundColor: '#5E35B1', padding: 18, flexDirection: 'row', alignItems: 'center' }}>
            <Ionicons name="alarm" size={24} color="#fff" style={{ marginRight: 10 }} />
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: 18, flex: 1 }}>
              {due.length} reminder{due.length === 1 ? '' : 's'} due
            </Text>
            <TouchableOpacity onPress={() => setClosed(true)} hitSlop={12}>
              <Ionicons name="close" size={26} color="#fff" />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 16 + insets.bottom }}>
            {due.map((r) => {
              const d = dueText(r);
              return (
                <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '700', color: colors.text, fontSize: 16 }}>{r.title}</Text>
                    <Text style={{ color: d.color, fontWeight: '600', fontSize: 13 }}>
                      {d.text}
                      {r.createdBy !== profile.id ? ` · from ${r.createdByName}` : ''}
                    </Text>
                    {r.note ? <Text style={{ color: colors.muted, fontSize: 13 }}>{r.note}</Text> : null}
                  </View>
                  <TouchableOpacity onPress={() => completeReminder(r, profile).catch(() => {})} style={{ backgroundColor: colors.primary, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8 }}>
                    <Text style={{ color: '#fff', fontWeight: '700' }}>Done</Text>
                  </TouchableOpacity>
                </View>
              );
            })}
            <View style={{ flexDirection: 'row', marginTop: 14 }}>
              <TouchableOpacity
                onPress={() => {
                  setClosed(true);
                  navigateTo('Reminders');
                }}
                style={{ flex: 1, alignItems: 'center', padding: 13, borderRadius: 14, backgroundColor: colors.primaryLight, marginRight: 8 }}
              >
                <Text style={{ color: colors.primaryDark, fontWeight: '700' }}>Open reminders</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setClosed(true)} style={{ flex: 1, alignItems: 'center', padding: 13, borderRadius: 14, borderWidth: 1, borderColor: colors.border }}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>Later</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
