import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

// null on iOS / Expo Go: the app then opens the UPI app and asks the user to confirm.
const UpiPay = Platform.OS === 'android' ? requireOptionalNativeModule('UpiPay') : null;

export default UpiPay;
