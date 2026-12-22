import React, { useEffect, useRef } from 'react';
import { View, TouchableOpacity, ActivityIndicator, Animated } from 'react-native';
import { Text } from '../i18n/Text';
import Svg, { Circle } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';

const SIZE = 76;
const R = 34;
const C = 2 * Math.PI * R;

// Round arrow with a progress ring: "Up next · Amount · 2 of 6 done". Last step turns into a tick.
export default function StepArrow({ done, total, next, final = false, busy = false, label, onPress }) {
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.sequence([
      Animated.timing(pulse, { toValue: 1.08, duration: 160, useNativeDriver: true }),
      Animated.spring(pulse, { toValue: 1, useNativeDriver: true, friction: 4 }),
    ]).start();
  }, [done]);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: 6 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 12, color: colors.muted }}>{final ? 'All set' : 'Up next'}</Text>
        <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text }} numberOfLines={1}>
          {label || (final ? 'Tap to submit' : next)}
        </Text>
        <Text style={{ fontSize: 12, color: colors.primary, fontWeight: '700' }}>
          {done} of {total} done
        </Text>
      </View>
      <TouchableOpacity onPress={onPress} disabled={busy} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel={final ? 'Submit' : `Next: ${next}`}>
        <Animated.View style={{ width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pulse }] }}>
          <Svg width={SIZE} height={SIZE} style={{ position: 'absolute' }}>
            <Circle cx={SIZE / 2} cy={SIZE / 2} r={R} stroke="#DDE4E0" strokeWidth={4} fill="none" />
            <Circle
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={R}
              stroke={colors.primary}
              strokeWidth={4}
              fill="none"
              strokeLinecap="round"
              strokeDasharray={`${(C * Math.min(done, total)) / total} ${C}`}
              transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
            />
          </Svg>
          <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', shadowColor: colors.primary, shadowOpacity: 0.35, shadowRadius: 9, shadowOffset: { width: 0, height: 4 }, elevation: 5 }}>
            {busy ? <ActivityIndicator color="#fff" /> : <Ionicons name={final ? 'checkmark' : 'arrow-forward'} size={26} color="#fff" />}
          </View>
        </Animated.View>
      </TouchableOpacity>
    </View>
  );
}
