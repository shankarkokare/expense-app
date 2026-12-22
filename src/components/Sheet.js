import React from 'react';
import { View, Modal, Pressable, KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { Text } from '../i18n/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme';

// A pop-up form that slides up from the bottom
export default function Sheet({ visible, onClose, title, children, footer }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={onClose} />
        <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 16, maxHeight: '90%' }}>
          <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: '#DDE4E0', alignSelf: 'center', marginBottom: 12 }} />
          {title ? <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 12 }}>{title}</Text> : null}
          <ScrollView keyboardShouldPersistTaps="handled">{children}</ScrollView>
          {footer ? <View style={{ marginTop: 8 }}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
