import React, { useState, useEffect } from 'react';
import { getInlineBill } from '../services/db';
import { View, Image, TouchableOpacity, Modal, Alert, Linking, ActivityIndicator } from 'react-native';
import { Text } from '../i18n/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { Button, styles as ui } from './ui';
import { colors } from '../theme';
import { fmtDateTime } from '../utils/format';

const MAX_BYTES = 10 * 1024 * 1024;

// Opens camera / gallery / file picker. Resolves to { uri, name, mimeType } or null.
async function pick(source) {
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Camera permission needed', 'Allow camera access in Settings to photograph bills.');
      return null;
    }
    const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.6 });
    if (res.canceled) return null;
    const a = res.assets[0];
    return { uri: a.uri, name: a.fileName || `bill_${Date.now()}.jpg`, mimeType: a.mimeType || 'image/jpeg' };
  }
  if (source === 'gallery') {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6 });
    if (res.canceled) return null;
    const a = res.assets[0];
    return { uri: a.uri, name: a.fileName || `bill_${Date.now()}.jpg`, mimeType: a.mimeType || 'image/jpeg' };
  }
  const res = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true });
  if (res.canceled) return null;
  const a = res.assets[0];
  if (a.size && a.size > MAX_BYTES) {
    Alert.alert('File too large', 'Bills must be under 10 MB.');
    return null;
  }
  return { uri: a.uri, name: a.name, mimeType: a.mimeType || (a.name?.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg') };
}

// Row of buttons: Camera · Gallery · PDF
export function BillPicker({ onPicked, busy }) {
  const go = async (src) => {
    try {
      const f = await pick(src);
      if (f) onPicked(f);
    } catch (e) {
      Alert.alert('Error', e.message);
    }
  };
  return (
    <View style={[ui.row, { flexWrap: 'wrap' }]}>
      <Button small variant="light" icon="camera-outline" title="Camera" onPress={() => go('camera')} disabled={busy} style={{ marginRight: 8, marginBottom: 8 }} />
      <Button small variant="light" icon="images-outline" title="Gallery" onPress={() => go('gallery')} disabled={busy} style={{ marginRight: 8, marginBottom: 8 }} />
      <Button small variant="light" icon="document-attach-outline" title="PDF / File" onPress={() => go('file')} disabled={busy} style={{ marginBottom: 8 }} />
      {busy ? <ActivityIndicator color={colors.primary} style={{ marginLeft: 10, marginBottom: 8 }} /> : null}
    </View>
  );
}

// Image source for a bill: Storage URL, local file, or the compressed copy kept in Firestore
const inlineCache = {};
function BillImage({ b, style, resizeMode }) {
  const [src, setSrc] = useState(b.url || b.uri || inlineCache[b.id] || null);
  useEffect(() => {
    if (src || !b.inline) return;
    let live = true;
    getInlineBill(b.id)
      .then((d) => {
        if (d) inlineCache[b.id] = d;
        if (live) setSrc(d);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [b.id]);
  if (!src) return <View style={[style, { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.border }]}><ActivityIndicator color={colors.muted} /></View>;
  return <Image source={{ uri: src }} style={style} resizeMode={resizeMode} />;
}

const isPdf = (b) => b.type === 'pdf' || b.mimeType === 'application/pdf' || b.contentType === 'application/pdf';

// Thumbnails. Works for uploaded bills ({url}) and not-yet-uploaded local files ({uri}).
export function BillGallery({ bills, onRemove, showMeta }) {
  const [view, setView] = useState(null);
  if (!bills?.length) return <Text style={{ color: colors.muted, marginBottom: 8 }}>No bills attached.</Text>;

  const open = (b) => {
    if (isPdf(b)) {
      const link = b.url || b.uri;
      Linking.openURL(link).catch(() => Alert.alert('Cannot open', 'No app available to open this PDF.'));
    } else setView(b);
  };

  return (
    <>
      <View style={[ui.row, { flexWrap: 'wrap', marginBottom: 6 }]}>
        {bills.map((b, i) => (
          <View key={b.id || b.uri || i} style={{ marginRight: 10, marginBottom: 10, width: 96 }}>
            <TouchableOpacity onPress={() => open(b)} activeOpacity={0.8}>
              {isPdf(b) ? (
                <View style={{ width: 96, height: 96, borderRadius: 10, backgroundColor: '#FDECEA', alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="document-text" size={36} color={colors.danger} />
                  <Text style={{ fontSize: 11, color: colors.danger, fontWeight: '700' }}>PDF</Text>
                </View>
              ) : (
                <BillImage b={b} style={{ width: 96, height: 96, borderRadius: 10, backgroundColor: colors.border }} />
              )}
            </TouchableOpacity>
            {onRemove ? (
              <TouchableOpacity
                onPress={() => onRemove(b)}
                style={{ position: 'absolute', top: -6, right: -6, backgroundColor: '#fff', borderRadius: 12 }}
                hitSlop={8}
              >
                <Ionicons name="close-circle" size={24} color={colors.danger} />
              </TouchableOpacity>
            ) : null}
            <Text style={{ fontSize: 11, color: colors.muted, marginTop: 3 }} numberOfLines={1}>
              {showMeta && b.uploadedByName ? b.uploadedByName : b.name}
            </Text>
          </View>
        ))}
      </View>

      <Modal visible={!!view} transparent animationType="fade" onRequestClose={() => setView(null)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)' }}>
          <View style={[ui.row, { justifyContent: 'space-between', padding: 14 }]}>
            <Text style={{ color: '#fff', flex: 1 }} numberOfLines={1}>
              {view?.uploadedByName ? `${view.uploadedByName} · ${fmtDateTime(view.at)}` : view?.name}
            </Text>
            <TouchableOpacity onPress={() => setView(null)} hitSlop={10}>
              <Ionicons name="close" size={28} color="#fff" />
            </TouchableOpacity>
          </View>
          {view ? <BillImage b={view} style={{ flex: 1 }} resizeMode="contain" /> : null}
        </SafeAreaView>
      </Modal>
    </>
  );
}
