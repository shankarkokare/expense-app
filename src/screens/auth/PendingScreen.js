import React from 'react';
import { View } from 'react-native';
import { Text } from '../../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { Screen, Button, Card } from '../../components/ui';
import { colors } from '../../theme';

export default function PendingScreen() {
  const { profile, logout } = useAuth();

  let icon = 'hourglass-outline';
  let title = 'Waiting for approval';
  let msg = 'Your account has been created. The admin needs to approve it before you can log in. This screen will update automatically once approved.';
  let color = colors.warning;

  if (!profile) {
    title = 'Finishing setup…';
    msg = 'Your account profile is being created. If this takes long, log out and try again.';
  } else if (profile.status === 'rejected') {
    icon = 'close-circle-outline';
    title = 'Request rejected';
    msg = 'The admin has rejected your account request. Please contact the admin.';
    color = colors.danger;
  } else if (profile.status === 'disabled') {
    icon = 'lock-closed-outline';
    title = 'Account disabled';
    msg = 'Your account has been disabled by the admin. Please contact the admin.';
    color = colors.muted;
  }

  return (
    <Screen edges={['top', 'bottom']} narrow>
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <Card style={{ alignItems: 'center', padding: 28 }}>
          <Ionicons name={icon} size={56} color={color} />
          <Text style={{ fontSize: 22, fontWeight: '700', marginTop: 14, color: colors.text }}>{title}</Text>
          {profile ? (
            <Text style={{ color: colors.muted, marginTop: 4 }}>
              {profile.name} · {profile.role === 'supervisor' ? 'Supervisor' : 'User'}
            </Text>
          ) : null}
          <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 14, lineHeight: 21 }}>{msg}</Text>
          <Button title="Log Out" variant="outline" onPress={logout} style={{ marginTop: 22, alignSelf: 'stretch' }} />
        </Card>
      </View>
    </Screen>
  );
}
