import React from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';

// Phone = 1 column, tablet = 2, large tablet landscape = 3
export function useLayout() {
  const { width } = useWindowDimensions();
  const isTablet = width >= 768;
  return { width, isTablet, columns: width >= 1100 ? 3 : isTablet ? 2 : 1 };
}

// footer: stays fixed at the bottom (e.g. total + submit button)
export function Screen({ children, edges = ['bottom'], narrow = false, footer }) {
  const { isTablet } = useLayout();
  const width = [isTablet && { paddingHorizontal: 28 }, { maxWidth: narrow ? 560 : 1200, width: '100%', alignSelf: 'center' }];
  return (
    <SafeAreaView style={styles.screen} edges={edges}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
          <View style={[styles.inner, ...width]}>{children}</View>
        </ScrollView>
        {footer ? (
          <View style={styles.footer}>
            <View style={[{ paddingHorizontal: 16 }, ...width]}>{footer}</View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// Tap-to-expand section (closed by default)
export function Collapsible({ title, count, icon, children, initiallyOpen = false, right }) {
  const [open, setOpen] = React.useState(initiallyOpen);
  return (
    <View style={{ marginBottom: 12 }}>
      <TouchableOpacity onPress={() => setOpen((o) => !o)} activeOpacity={0.8} style={[styles.card, styles.row, { marginBottom: open ? 8 : 0, paddingVertical: 16 }]}>
        {icon ? <Ionicons name={icon} size={22} color={colors.primary} style={{ marginRight: 10 }} /> : null}
        <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text, flex: 1 }}>{title}</Text>
        {count != null ? (
          <View style={{ backgroundColor: colors.primaryLight, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3, marginRight: 8 }}>
            <Text style={{ color: colors.primaryDark, fontWeight: '700' }}>{count}</Text>
          </View>
        ) : null}
        {right}
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.muted} />
      </TouchableOpacity>
      {open ? children : null}
    </View>
  );
}

// Numbered form section with a heading
export function Section({ step, title, subtitle, children, style, icon, color = colors.primary }) {
  return (
    <View style={[styles.card, { padding: 0, overflow: 'hidden' }, style]}>
      <View style={[styles.row, { paddingHorizontal: 16, paddingVertical: 12, backgroundColor: color + '0F', borderBottomWidth: 1, borderBottomColor: color + '1F' }]}>
        {step || icon ? (
          <View style={[styles.stepDot, { backgroundColor: color, width: 32, height: 32, borderRadius: 11 }]}>
            {icon ? <Ionicons name={icon} size={17} color="#fff" /> : <Text style={{ color: '#fff', fontWeight: '800', fontSize: 14 }}>{step}</Text>}
          </View>
        ) : null}
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>{title}</Text>
          {subtitle ? <Text style={{ fontSize: 12, color: colors.muted, marginTop: 1 }}>{subtitle}</Text> : null}
        </View>
        {step && icon ? <Text style={{ color: color, fontWeight: '800', fontSize: 12 }}>STEP {step}</Text> : null}
      </View>
      <View style={{ padding: 16, paddingBottom: 8 }}>{children}</View>
    </View>
  );
}

export function Grid({ items, renderItem, keyExtractor }) {
  const { columns } = useLayout();
  return (
    <View style={styles.grid}>
      {items.map((it, i) => (
        <View key={keyExtractor ? keyExtractor(it) : i} style={{ width: `${100 / columns}%`, paddingHorizontal: 6 }}>
          {renderItem(it)}
        </View>
      ))}
    </View>
  );
}

export function Card({ children, style, onPress }) {
  const Comp = onPress ? TouchableOpacity : View;
  return (
    <Comp activeOpacity={0.7} onPress={onPress} style={[styles.card, style]}>
      {children}
    </Comp>
  );
}

export function Button({ title, onPress, variant = 'primary', loading, disabled, icon, small, style }) {
  const bg = { primary: colors.primary, danger: colors.danger, outline: 'transparent', light: colors.primaryLight }[variant];
  const fg = { primary: '#fff', danger: '#fff', outline: colors.primary, light: colors.primaryDark }[variant];
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.8}
      style={[
        styles.btn,
        small && styles.btnSmall,
        { backgroundColor: bg, borderColor: variant === 'outline' ? colors.primary : bg },
        variant === 'primary' && !small && styles.btnShadow,
        (disabled || loading) && { opacity: 0.5 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={styles.row}>
          {icon ? <Ionicons name={icon} size={small ? 16 : 18} color={fg} style={{ marginRight: 6 }} /> : null}
          <Text style={[styles.btnText, small && { fontSize: 14 }, { color: fg }]}>{title}</Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

export function Input({ label, style, ...props }) {
  return (
    <View style={{ marginBottom: 14 }}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <TextInput
        placeholderTextColor="#9AA39E"
        {...props}
        style={[styles.input, props.multiline && { minHeight: 80, textAlignVertical: 'top' }, style]}
      />
    </View>
  );
}

export function Badge({ meta }) {
  if (!meta) return null;
  return (
    <View style={[styles.badge, { backgroundColor: meta.color + '1A' }]}>
      <Text style={[styles.badgeText, { color: meta.color }]}>{meta.label}</Text>
    </View>
  );
}

// Selectable chips. options: [{key,label,icon?}]. multi → value is array.
export function Chips({ options, value, onChange, multi = false, scroll = true }) {
  const isOn = (k) => (multi ? (value || []).includes(k) : value === k);
  const press = (k) => {
    if (!multi) return onChange(k);
    const cur = value || [];
    onChange(cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k]);
  };
  const chips = options.map((o) => (
    <TouchableOpacity
      key={o.key}
      onPress={() => press(o.key)}
      style={[styles.chip, isOn(o.key) && styles.chipOn]}
      activeOpacity={0.8}
    >
      {o.icon ? (
        <Ionicons name={o.icon} size={15} color={isOn(o.key) ? '#fff' : colors.muted} style={{ marginRight: 5 }} />
      ) : null}
      <Text style={[styles.chipText, isOn(o.key) && { color: '#fff' }]}>{o.label}</Text>
    </TouchableOpacity>
  ));
  return scroll ? (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12, flexGrow: 0 }}>
      {chips}
    </ScrollView>
  ) : (
    <View style={[styles.row, { flexWrap: 'wrap', marginBottom: 6 }]}>{chips}</View>
  );
}

export function Label({ children }) {
  return <Text style={styles.label}>{children}</Text>;
}

export function Title({ children, style }) {
  return <Text style={[styles.title, style]}>{children}</Text>;
}

export function Field({ label, value }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Text style={styles.fieldValue}>{value || '—'}</Text>
    </View>
  );
}

export function Empty({ icon = 'file-tray-outline', text }) {
  return (
    <View style={styles.empty}>
      <Ionicons name={icon} size={42} color="#B7C0BB" />
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

export function Loader() {
  return (
    <View style={[styles.screen, { alignItems: 'center', justifyContent: 'center' }]}>
      <ActivityIndicator size="large" color={colors.primary} />
    </View>
  );
}

export function Stat({ label, value, icon, color = colors.primary, onPress }) {
  return (
    <Card onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: color + '0A', borderColor: color + '2E', overflow: 'hidden' }}>
      <View style={{ position: 'absolute', right: -16, top: -16, width: 64, height: 64, borderRadius: 32, backgroundColor: color + '12' }} />
      <View style={[styles.statIcon, { backgroundColor: color }]}>
        <Ionicons name={icon} size={22} color="#fff" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.statValue, { color }]}>{value}</Text>
        <Text style={styles.statLabel}>{label}</Text>
      </View>
    </Card>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  inner: { flex: 1, width: '100%', alignSelf: 'center', padding: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6 },
  row: { flexDirection: 'row', alignItems: 'center' },
  card: {
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E6EEEA',
    shadowColor: '#0B3D2A',
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  footer: {
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingVertical: 10,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: -2 },
    elevation: 8,
  },
  stepDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  btn: {
    height: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    borderWidth: 1.5,
  },
  btnShadow: { shadowColor: colors.primary, shadowOpacity: 0.28, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
  btnSmall: { height: 38, borderRadius: 12, paddingHorizontal: 14 },
  btnText: { fontSize: 16, fontWeight: '700' },
  label: { fontSize: 13, fontWeight: '600', color: colors.muted, marginBottom: 6 },
  input: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.text,
    backgroundColor: '#FBFCFB',
  },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, alignSelf: 'flex-start' },
  badgeText: { fontSize: 12, fontWeight: '700' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderRadius: 22,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 8,
    marginBottom: 8,
  },
  chipOn: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
    shadowColor: colors.primary,
    shadowOpacity: 0.3,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  chipText: { fontSize: 14, color: colors.text, fontWeight: '600' },
  title: { fontSize: 19, fontWeight: '800', color: colors.text, marginBottom: 10, marginTop: 8 },
  field: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  fieldLabel: { fontSize: 12, color: colors.muted, marginBottom: 2 },
  fieldValue: { fontSize: 15, color: colors.text },
  empty: { alignItems: 'center', padding: 40 },
  emptyText: { color: colors.muted, marginTop: 10, fontSize: 15, textAlign: 'center' },
  statIcon: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  statValue: { fontSize: 21, fontWeight: '800', color: colors.text },
  statLabel: { fontSize: 13, color: colors.muted, marginTop: 2 },
});
