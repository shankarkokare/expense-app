import { createNavigationContainerRef } from '@react-navigation/native';

// Lets code outside a screen (the voice assistant) open a screen
export const navRef = createNavigationContainerRef();
export const navigateTo = (name, params) => {
  if (navRef.isReady()) navRef.navigate(name, params);
};

// Every page is a plain stack page now (no bottom tabs)
export const goTo = (navigation, name, params) => navigation.navigate(name, params);
