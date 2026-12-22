import React from 'react';
import { Text } from '../../i18n/Text';
import { useUsers, useInbox } from '../../hooks';
import { APP_BUILD } from '../../version';
import { Screen } from '../../components/ui';
import MoreTiles from '../../components/MoreTiles';
import { colors } from '../../theme';

// Admin "More": everything that isn't a Home quick action, as colour tiles
export default function AdminMore({ navigation }) {
  const users = useUsers() || [];
  const inbox = useInbox() || [];
  const go = (n) => () => navigation.navigate(n);
  const items = [
    { icon: 'call', color: '#1B7F5A', title: 'People & calls', onPress: go('People') },
    { icon: 'analytics', color: '#2D6CDF', title: 'Insights', onPress: go('Dashboard') },
    { icon: 'pie-chart', color: '#3949AB', title: 'Reports', onPress: go('Reports') },
    { icon: 'wallet', color: '#0E7C7B', title: 'Supervisor funds', onPress: go('SupervisorFunds') },
    { icon: 'people', color: '#7B4DD6', title: 'Users', badge: users.filter((u) => u.status === 'pending').length, onPress: go('Users') },
    { icon: 'list', color: '#D98A00', title: 'Dropdown lists', onPress: go('MasterLists') },
    { icon: 'language', color: '#C2185B', title: 'Marathi names', onPress: go('MarathiNames') },
    { icon: 'storefront', color: '#6D4C41', title: 'Vendors', onPress: go('Vendors') },
    { icon: 'logo-whatsapp', color: '#25A35A', title: 'WhatsApp bills', badge: inbox.length, onPress: go('WhatsAppInbox') },
    { icon: 'person', color: '#455A64', title: 'My profile', onPress: go('Profile') },
  ];
  return (
    <Screen narrow>
      <MoreTiles items={items} />
      <Text style={{ color: colors.muted, fontSize: 12, textAlign: 'center', marginTop: 8 }}>App build {APP_BUILD}</Text>
    </Screen>
  );
}
