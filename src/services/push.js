// Call notifications that reach a phone even when the app is closed.
// Each phone saves its Expo push token in pushTokens/{uid}; the caller's phone sends the notification through Expo's push service.
// Needs the Firebase (FCM) setup for Android builds: google-services.json in the build and the FCM key on expo.dev.
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';

const PROJECT_ID = '5a426abc-e2f8-4326-aed5-120881f7935a';

// while the app is open the call screen rings by itself, so call notifications stay quiet then
Notifications.setNotificationHandler({
  handleNotification: async (n) => {
    const call = n && n.request && n.request.content && n.request.content.data && n.request.content.data.kind === 'call';
    return { shouldShowAlert: !call, shouldShowBanner: !call, shouldShowList: true, shouldPlaySound: !call, shouldSetBadge: false };
  },
});

export async function registerPush(profile) {
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('calls', {
        name: 'Calls',
        importance: Notifications.AndroidImportance.MAX,
        sound: 'default',
        vibrationPattern: [0, 800, 600, 800, 600, 800],
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        bypassDnd: true,
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return null;
    const token = (await Notifications.getExpoPushTokenAsync({ projectId: PROJECT_ID })).data;
    if (token) await setDoc(doc(db, 'pushTokens', profile.id), { token, name: profile.name || '', platform: Platform.OS, updatedAt: serverTimestamp() });
    return token;
  } catch (e) {
    console.warn('Push notifications are not set up:', e && e.message);
    return null;
  }
}

export async function notifyCall(peerId, fromName, type, callId) {
  try {
    const s = await getDoc(doc(db, 'pushTokens', peerId));
    const to = s.exists() ? s.data().token : null;
    if (!to) return;
    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        to,
        title: type === 'video' ? `📹 ${fromName} · video call` : `📞 ${fromName} is calling`,
        body: 'Tap to answer · उत्तर देण्यासाठी टॅप करा',
        channelId: 'calls',
        priority: 'high',
        sound: 'default',
        ttl: 45,
        data: { kind: 'call', callId },
      }),
    });
  } catch (e) {}
}
