import { initializeApp, getApps, getApp } from 'firebase/app';
import { initializeAuth, getAuth, getReactNativePersistence } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import { getFunctions } from 'firebase/functions';
import AsyncStorage from '@react-native-async-storage/async-storage';

// TODO: Replace with your Firebase project's config
// (Firebase console → Project settings → Your apps → Web app → Config)
const firebaseConfig = {
  apiKey: 'AIzaSyAbpWNLQO8FNdBgECPIf4YgXz-_I5bF2bc',
  authDomain: 'expense-manager-bbadd.firebaseapp.com',
  projectId: 'expense-manager-bbadd',
  storageBucket: 'expense-manager-bbadd.firebasestorage.app', // needed for bill uploads
  messagingSenderId: '77703820892',
  appId: '1:77703820892:web:2270b196f5406790651899',
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

let auth;
try {
  // Keeps users logged in between app launches
  auth = initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) });
} catch (e) {
  auth = getAuth(app);
}

export { auth };
export const db = getFirestore(app);
export const storage = getStorage(app);
// Must match REGION in functions/index.js
export const functions = getFunctions(app, 'asia-south1');
