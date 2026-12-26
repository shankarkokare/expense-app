import React, { useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import RootNavigator from './src/navigation/RootNavigator';
import { navRef } from './src/navigation/navRef';
import { getLang, setLang, onLang, loadSavedLang, setCustomNames } from './src/i18n';
import { watchTranslations } from './src/services/db';
import { registerPush } from './src/services/push';

// Language follows the user's profile (English / मराठी); the screens are rebuilt when it changes
function Root() {
  const { profile } = useAuth();
  const [lang, setL] = useState(getLang());
  useEffect(() => {
    loadSavedLang();
    return onLang(setL);
  }, []);
  // Marathi names the admin typed for expense / item names
  const [, setNamesVer] = useState(0);
  const approved = !!(profile && profile.status === 'approved');
  useEffect(() => {
    if (!approved) return undefined;
    return watchTranslations((d) => {
      setCustomNames(d && d.map);
      setNamesVer((v) => v + 1);
    });
  }, [approved]);
  // this phone can be rung for calls even when the app is closed
  useEffect(() => {
    if (approved && profile) registerPush(profile);
  }, [approved, profile && profile.id]);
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
