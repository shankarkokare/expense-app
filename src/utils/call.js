import { Linking, Alert } from 'react-native';

// Phone numbers are saved as typed; a 10-digit Indian number gets +91 for WhatsApp
const digits = (p) => String(p || '').replace(/[^\d+]/g, '');
function intl(p) {
  let d = digits(p).replace(/^\+/, '');
  if (d.length === 10) d = '91' + d;
  if (d.length === 11 && d.startsWith('0')) d = '91' + d.slice(1);
  return d;
}

const noPhone = (name) =>
  Alert.alert('No phone number', `${name || 'This person'} has not added a phone number yet. They can add it in My Profile.`);

// Voice call: opens the phone dialler
export function voiceCall(phone, name) {
  if (!digits(phone)) return noPhone(name);
  Linking.openURL(`tel:${digits(phone)}`).catch(() => Alert.alert('Could not call', 'This phone cannot make calls.'));
}

// Video call: opens their WhatsApp chat, where the video button starts the call
export function videoCall(phone, name) {
  if (!digits(phone)) return noPhone(name);
  const n = intl(phone);
  Linking.openURL(`whatsapp://send?phone=${n}`).catch(() =>
    Linking.openURL(`https://wa.me/${n}`).catch(() => Alert.alert('WhatsApp not found', 'Install WhatsApp to make video calls.'))
  );
}
