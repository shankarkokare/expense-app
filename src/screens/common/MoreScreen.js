import React from 'react';
import { Text } from '../../i18n/Text';
import { useAuth } from '../../context/AuthContext';
import { APP_BUILD } from '../../version';
import { Screen } from '../../components/ui';
import MoreTiles from '../../components/MoreTiles';
import { colors } from '../../theme';

// "More" for supervisors and users: everything that isn't a Home quick action
export default function MoreScreen({ navigation }) {
  const { profile } = useAuth();
  const isSup = profile.role === 'supervisor';
  const go = (n) => () => navigation.navigate(n);
  const items = [
    { icon: 'call', color: '#1B7F5A', title: 'Call admin', onPress: go('People') },
    { icon: 'pie-chart', color: '#2D6CDF', title: 'Reports', onPress: go('Reports') },
    ...(isSup ? [{ icon: 'list', color: '#D98A00', title: 'Dropdown lists', onPress: go('MasterLists') }] : []),
    { icon: 'person', color: '#455A64', title: 'My profile', onPress: go('Profile') },
  ];
  return (
    <Screen narrow>
      <MoreTiles items={items} />
      <Text style={{ color: colors.muted, fontSize: 12, textAlign: 'center', marginTop: 8 }}>App build {APP_BUILD}</Text>
    </Screen>
  );
}
