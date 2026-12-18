import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

// null on iOS, in Expo Go, or on web: SMS reading needs an Android development/production build.
const SmsReader = Platform.OS === 'android' ? requireOptionalNativeModule('SmsReader') : null;

export default SmsReader;
