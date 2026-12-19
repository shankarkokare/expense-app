import React from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { voiceCall, videoCall } from '../utils/call';

// Round green "call" and blue "video" buttons
export default function CallButtons({ phone, name, size = 36, style }) {
  const b = { width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' };
  return (
    <View style={[{ flexDirection: 'row' }, style]}>
      <TouchableOpacity onPress={() => voiceCall(phone, name)} hitSlop={6} accessibilityLabel={`Call ${name || ''}`} style={[b, { backgroundColor: '#E9F7EF', marginRight: 6 }]}>
        <Ionicons name="call" size={size * 0.45} color="#1B7F5A" />
      </TouchableOpacity>
      <TouchableOpacity onPress={() => videoCall(phone, name)} hitSlop={6} accessibilityLabel={`Video call ${name || ''}`} style={[b, { backgroundColor: '#EAF1FD' }]}>
        <Ionicons name="videocam" size={size * 0.48} color="#2D6CDF" />
      </TouchableOpacity>
    </View>
  );
}
