import React, { useEffect, useState } from 'react';
import { View, Text, Switch, Linking, Platform } from 'react-native';
import { useExpenses, useBankTxns, useSettlements, useFundTxns } from '../hooks';
import { summaryMr, speakMr, stopSpeaking, isVoiceMuted, setVoiceMuted, hasMarathiVoice } from '../services/voice';
import { Card, Button, styles as ui } from './ui';
import { colors } from '../theme';

// My Profile: turn the Marathi voice greeting on/off and hear it now
export default function VoiceSettings({ profile }) {
  const expenses = useExpenses(profile);
  const bankTxns = useBankTxns(profile);
  const settlements = useSettlements(profile);
  const fundTxns = useFundTxns(profile);
  const [on, setOn] = useState(true);
  const [mr, setMr] = useState(true);

  useEffect(() => {
    isVoiceMuted(profile.id).then((m) => setOn(!m));
    hasMarathiVoice().then(setMr);
    return () => stopSpeaking();
  }, [profile.id]);

  const ready = expenses && bankTxns && settlements && fundTxns;
  const play = () => speakMr(summaryMr(profile, { expenses, bankTxns, settlements, fundTxns })).catch(() => {});

  return (
    <Card style={{ padding: 18 }}>
      <View style={[ui.row, { justifyContent: 'space-between', marginBottom: 6 }]}>
        <View style={{ flex: 1, marginRight: 10 }}>
          <Text style={{ fontWeight: '700', color: colors.text }}>Voice greeting (Marathi)</Text>
          <Text style={{ color: colors.muted, fontSize: 13 }}>Once a day when the app opens: greeting and your pending work.</Text>
        </View>
        <Switch
          value={on}
          onValueChange={(v) => {
            setOn(v);
            setVoiceMuted(profile.id, !v);
            if (!v) stopSpeaking();
          }}
          trackColor={{ true: colors.primary }}
        />
      </View>
      <View style={[ui.row, { marginTop: 6 }]}>
        <Button small icon="volume-high-outline" title="Play now" disabled={!ready} onPress={play} style={{ marginRight: 8 }} />
        <Button small variant="outline" icon="stop-outline" title="Stop" onPress={stopSpeaking} />
      </View>
      {!mr && Platform.OS === 'android' ? (
        <Text style={{ color: colors.warning, fontSize: 12, marginTop: 10 }} onPress={() => Linking.sendIntent('com.android.settings.TTS_SETTINGS').catch(() => {})}>
          No Marathi voice found on this phone, so it may sound wrong. Install it in Settings → Text-to-speech → Speech Recognition & Synthesis from Google → Install voice data → मराठी. (Tap here to open)
        </Text>
      ) : null}
    </Card>
  );
}
