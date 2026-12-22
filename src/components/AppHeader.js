import React from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Text } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme';

// Green "Home" pill shown on the right of every page except Home
export function HomeButton({ navigation }) {
  return (
    <TouchableOpacity
      onPress={() => navigation.popToTop ? navigation.popToTop() : navigation.navigate('Home')}
      activeOpacity={0.85}
      accessibilityLabel="Go to Home"
      style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.primary, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7, marginLeft: 8 }}
    >
      <Ionicons name="home" size={15} color="#fff" style={{ marginRight: 5 }} />
      <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>Home</Text>
    </TouchableOpacity>
  );
}

// One header for every page: round Back button, title, the page's own buttons, then Home
export default function AppHeader({ navigation, route, options, back }) {
  const insets = useSafeAreaInsets();
  const title = options.title ?? route.name;
  const extra = options.headerRight ? options.headerRight({ tintColor: colors.primary }) : null;
  const isHome = route.name === 'Home';
  const bg = (options.headerStyle && options.headerStyle.backgroundColor) || colors.bg;
  const ink = options.headerTintColor || colors.text;
  const dark = bg !== colors.bg;
  return (
    <View style={{ backgroundColor: bg, paddingTop: insets.top + 8, paddingBottom: 10, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center' }}>
      {back ? (
        <TouchableOpacity
          onPress={navigation.goBack}
          accessibilityLabel="Back"
          activeOpacity={0.8}
          style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: dark ? '#ffffff1A' : '#fff', alignItems: 'center', justifyContent: 'center', marginRight: 12, shadowColor: '#0B3D2A', shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 }}
        >
          <Ionicons name="chevron-back" size={22} color={ink} />
        </TouchableOpacity>
      ) : null}
      <Text style={{ flex: 1, fontSize: 19, fontWeight: '800', color: ink }} numberOfLines={1}>
        {title}
      </Text>
      {extra ? <View style={{ marginLeft: 8 }}>{extra}</View> : null}
      {!isHome ? <HomeButton navigation={navigation} /> : null}
    </View>
  );
}
