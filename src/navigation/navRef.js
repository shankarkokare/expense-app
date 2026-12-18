import { createNavigationContainerRef } from '@react-navigation/native';

// Lets code outside a screen (the voice assistant) open a screen
export const navRef = createNavigationContainerRef();
export const navigateTo = (name, params) => {
  if (navRef.isReady()) navRef.navigate(name, params);
};

// Bottom tabs live inside the "Main" stack screen; everything else is a stack screen
const TAB_NAMES = ['Home', 'Requests', 'Events', 'Money', 'Farms', 'More', 'Tasks', 'Reports', 'My Requests'];
export const goTo = (navigation, name, params) =>
  TAB_NAMES.includes(name) ? navigation.navigate('Main', { screen: name, params }) : navigation.navigate(name, params);
