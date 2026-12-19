import React from 'react';
import { View, TouchableOpacity, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { voiceCall } from '../utils/call';
import { useCalls } from './CallProvider';

// Round green "call" and blue "video" buttons. Calls go through the app itself;
// long-press the green button to use the normal phone dialer instead.
export default function CallButtons({ uid, phone, name, size = 36, style }) {
  const { startCall } = useCalls();
  const b = { width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' };
  const go = (type) => {
    if (!uid) return phone ? voiceCall(phone, name) : Alert.alert('Cannot call', 'No user found to call.');
    startCall({ id: uid, name }, type);
  };
  return (
    <View style={[{ flexDirection: 'row' }, style]}>
      <TouchableOpacity onPress={() => go('voice')} onLongPress={() => (phone ? voiceCall(phone, name) : null)} hitSlop={6} accessibilityLabel={`Call ${name || ''}`} style={[b, { backgroundColor: '#E9F7EF', marginRight: 6 }]}>
        <Ionicons name="call" size={size * 0.45} color="#1B7F5A" />
      </TouchableOpacity>
      <TouchableOpacity onPress={() => go('video')} hitSlop={6} accessibilityLabel={`Video call ${name || ''}`} style={[b, { backgroundColor: '#EAF1FD' }]}>
        <Ionicons name="videocam" size={size * 0.48} color="#2D6CDF" />
      </TouchableOpacity>
    </View>
  );
}
