import React, { useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import RootNavigator from './src/navigation/RootNavigator';
import { navRef } from './src/navigation/navRef';
import { getLang, setLang, onLang, loadSavedLang } from './src/i18n';

// Language follows the user's profile (English / मराठी); the screens are rebuilt when it changes
function Root() {
  const { profile } = useAuth();
  const [lang, setL] = useState(getLang());
  useEffect(() => {
    loadSavedLang();
    return onLang(setL);
  }, []);
  useEffect(() => {
    if (profile && profile.language) setLang(profile.language);
  }, [profile && profile.language]);
  return (
    <NavigationContainer key={lang} ref={navRef}>
      <StatusBar style="dark" />
      <RootNavigator />
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <Root />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
