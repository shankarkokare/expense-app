import React, { useRef, useState } from 'react';
import { View, Animated, PanResponder, ActivityIndicator, TouchableOpacity } from 'react-native';
import { Text } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';

const THUMB = 52;
const PAD = 5;

// Drag the round green button to the right to continue (or to submit)
export default function SlideButton({ label, onComplete, final = false, busy = false, disabled = false }) {
  const [w, setW] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  const max = Math.max(0, w - THUMB - PAD * 2);
  const maxRef = useRef(0);
  maxRef.current = max;
  const cb = useRef(onComplete);
  cb.current = onComplete;
  const off = useRef(false);
  off.current = disabled || busy;

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !off.current,
      onMoveShouldSetPanResponder: (_, g) => !off.current && Math.abs(g.dx) > 4,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => x.setValue(Math.min(Math.max(0, g.dx), maxRef.current)),
      onPanResponderRelease: (_, g) => {
        if (g.dx > maxRef.current * 0.7) {
          Animated.timing(x, { toValue: maxRef.current, duration: 120, useNativeDriver: false }).start(() => {
            cb.current && cb.current();
            Animated.timing(x, { toValue: 0, duration: 250, delay: 250, useNativeDriver: false }).start();
          });
        } else {
          Animated.spring(x, { toValue: 0, useNativeDriver: false, bounciness: 8 }).start();
        }
      },
    })
  ).current;

  const fill = x.interpolate({ inputRange: [0, Math.max(1, max)], outputRange: [THUMB + PAD * 2, Math.max(THUMB + PAD * 2, w)], extrapolate: 'clamp' });
  const textOpacity = x.interpolate({ inputRange: [0, Math.max(1, max * 0.6)], outputRange: [1, 0.15], extrapolate: 'clamp' });

  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={{ height: THUMB + PAD * 2, borderRadius: (THUMB + PAD * 2) / 2, backgroundColor: disabled ? '#E8ECEA' : colors.primaryLight, justifyContent: 'center', overflow: 'hidden' }}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={() => !off.current && onComplete && onComplete()}
    >
      <Animated.View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: fill, backgroundColor: colors.primary, borderRadius: (THUMB + PAD * 2) / 2, opacity: 0.18 }} />
      <Animated.Text style={{ opacity: textOpacity, textAlign: 'center', paddingLeft: THUMB, fontSize: 15, fontWeight: '700', color: disabled ? colors.muted : colors.primaryDark }}>
        {busy ? 'Please wait…' : label}
      </Animated.Text>
      <View style={{ position: 'absolute', right: 20, flexDirection: 'row', opacity: 0.45 }}>
        <Ionicons name="chevron-forward" size={16} color={colors.primary} />
        <Ionicons name="chevron-forward" size={16} color={colors.primary} style={{ marginLeft: -6 }} />
      </View>
      <Animated.View
        {...pan.panHandlers}
        style={{ position: 'absolute', left: PAD, top: PAD, width: THUMB, height: THUMB, borderRadius: THUMB / 2, backgroundColor: disabled ? colors.muted : colors.primary, alignItems: 'center', justifyContent: 'center', transform: [{ translateX: x }], shadowColor: colors.primary, shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 5 }}
      >
        {busy ? <ActivityIndicator color="#fff" /> : <Ionicons name={final ? 'checkmark' : 'arrow-forward'} size={24} color="#fff" />}
      </Animated.View>
    </View>
  );
}

// Step circles: done = green tick, current = glowing; tap one you've reached to jump there
export function StepCircles({ steps, current, reached, onPick }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', marginBottom: 14, marginHorizontal: -6 }}>
      {steps.map((s, i) => {
        const n = i + 1;
        const done = n < current;
        const cur = n === current;
        const on = done || cur;
        const can = n <= reached && !cur;
        return (
          <React.Fragment key={s.key}>
            <TouchableOpacity
              disabled={!can}
              onPress={() => onPick(n)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`Step ${n}: ${s.label}`}
              style={{ alignItems: 'center', width: 54 }}
            >
              <View
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 17,
                  backgroundColor: on ? colors.primary : '#fff',
                  borderWidth: cur ? 3 : 1.5,
                  borderColor: cur ? '#A9DCC6' : on ? colors.primary : '#DDE4E0',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name={done ? 'checkmark' : s.icon} size={16} color={on ? '#fff' : '#9AA39F'} />
              </View>
              <Text style={{ fontSize: 10, marginTop: 5, fontWeight: cur ? '800' : '600', color: on ? colors.primaryDark : '#9AA39F' }} numberOfLines={1}>
                {s.label}
              </Text>
            </TouchableOpacity>
            {n < steps.length ? <View style={{ flex: 1, height: 2, marginTop: 16, marginHorizontal: -8, backgroundColor: n < current ? colors.primary : '#DDE4E0' }} /> : null}
          </React.Fragment>
        );
      })}
    </View>
  );
}
