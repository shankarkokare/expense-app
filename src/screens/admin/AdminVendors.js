import React, { useState } from 'react';
import { View } from 'react-native';
import { Text } from '../../i18n/Text';
import { useVendors } from '../../hooks';
import { Screen, Grid, Card, Button, Input, Badge, Empty, Loader, styles as ui } from '../../components/ui';
import { colors } from '../../theme';
import { catOf } from '../../utils/format';

export default function AdminVendors({ navigation }) {
  const vendors = useVendors();
  const [q, setQ] = useState('');
  if (!vendors) return <Loader />;

  const list = vendors.filter((v) => (v.name + ' ' + (v.phone || '')).toLowerCase().includes(q.toLowerCase()));

  return (
    <Screen>
      <Button title="Onboard New Vendor" icon="add" onPress={() => navigation.navigate('VendorForm')} style={{ marginBottom: 14 }} />
      <Input placeholder="Search vendors" value={q} onChangeText={setQ} />
      {list.length === 0 ? (
        <Empty icon="storefront-outline" text="No vendors yet. Onboard vendors so users can select them." />
      ) : (
        <Grid
          items={list}
          keyExtractor={(v) => v.id}
          renderItem={(v) => (
            <Card onPress={() => navigation.navigate('VendorForm', { vendor: v })}>
              <View style={[ui.row, { justifyContent: 'space-between' }]}>
                <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text, flex: 1 }}>{v.name}</Text>
                <Badge meta={v.active ? { label: 'Active', color: colors.primary } : { label: 'Inactive', color: '#7F8C8D' }} />
              </View>
              <Text style={{ color: colors.muted, marginTop: 4 }}>
                {v.contactPerson ? v.contactPerson + ' · ' : ''}
                {v.phone || 'No phone'}
              </Text>
              <Text style={{ color: colors.muted, marginTop: 2 }}>
                {(v.categories || []).map((c) => catOf(c).label).join(', ')}
              </Text>
            </Card>
          )}
        />
      )}
    </Screen>
  );
}
