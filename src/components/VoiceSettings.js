import React, { useEffect, useState } from 'react';
import { View, Switch, Linking, Platform } from 'react-native';
import { Text } from '../i18n/Text';
import { isVoiceMuted, setVoiceMuted, getVoiceLang, setVoiceLang, hasMarathiVoice, openAssistant } from '../services/voice';
import { Card, Button, Chips, Label, styles as ui } from './ui';
import { colors } from '../theme';

// My Profile: voice assistant on/off, language, start now
export default function VoiceSettings({ profile }) {
  const [on, setOn] = useState(true);
  const [lang, setLang] = useState('en');
  const [mrVoice, setMrVoice] = useState(true);

  useEffect(() => {
    isVoiceMuted(profile.id).then((m) => setOn(!m));
    getVoiceLang(profile.id).then(setLang);
    hasMarathiVoice().then(setMrVoice);
  }, [profile.id]);

  return (
    <Card style={{ padding: 18 }}>
      <View style={[ui.row, { justifyContent: 'space-between', marginBottom: 10 }]}>
        <View style={{ flex: 1, marginRight: 10 }}>
          <Text style={{ fontWeight: '700', color: colors.text }}>Voice assistant</Text>
          <Text style={{ color: colors.muted, fontSize: 13 }}>
            When you open the app: greeting and pending work, then raise expenses{profile.role === 'admin' ? ' and review approvals' : ''} by voice. You can also tap the mic at the top.
          </Text>
        </View>
        <Switch
          value={on}
          onValueChange={(v) => {
            setOn(v);
            setVoiceMuted(profile.id, !v);
          }}
          trackColor={{ true: colors.primary }}
        />
      </View>
      <Label>Language</Label>
      <Chips
        options={[
          { key: 'en', label: 'English' },
          { key: 'mr', label: 'मराठी (Marathi)' },
        ]}
        value={lang}
        onChange={(k) => {
          setLang(k);
          setVoiceLang(profile.id, k);
        }}
        scroll={false}
      />
      {profile.role !== 'user' ? <Button small icon="mic-outline" title="Start voice assistant" onPress={openAssistant} style={{ alignSelf: 'flex-start' }} /> : null}
      {lang === 'mr' && !mrVoice && Platform.OS === 'android' ? (
        <Text style={{ color: colors.warning, fontSize: 12, marginTop: 10 }} onPress={() => Linking.sendIntent('com.android.settings.TTS_SETTINGS').catch(() => {})}>
          No Marathi voice found on this phone, so it may sound wrong. Install it: Settings → Text-to-speech → Speech Recognition & Synthesis from Google → Install voice data → मराठी. (Tap here to open)
        </Text>
      ) : null}
      <Text style={{ color: colors.muted, fontSize: 12, marginTop: 10 }}>Listening uses Google speech recognition and needs internet. Nothing is saved until you confirm.</Text>
    </Card>
  );
}
