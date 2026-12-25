import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { getInitialNotification, getMessaging, onNotificationOpenedApp } from '@react-native-firebase/messaging';
import type { useAlertTaps } from '@almash/kit/native-app/useGlance';
import { answered } from './alerts';

type Taps = Parameters<typeof useAlertTaps>;
type TapNotifications = NonNullable<Taps[0]>;
type TapResponse = NonNullable<ReturnType<TapNotifications['getLastNotificationResponse']>>;
// Where the taps on alerts come from. An iPhone hands them to expo-notifications, with the button that was pressed (Not me, OK);
// Android hands a tap on an alert that arrived while the app was closed to Firebase.
export const iosTaps: TapNotifications = {
  getLastNotificationResponse: () => { const r = Notifications.getLastNotificationResponse(); return r && (answered(r, r.actionIdentifier) as TapResponse); },
  clearLastNotificationResponse: () => Notifications.clearLastNotificationResponse(),
  addNotificationResponseReceivedListener: (l) => Notifications.addNotificationResponseReceivedListener((r) => l(answered(r, r.actionIdentifier) as TapResponse))
};
export const androidTaps: Taps[1] = Platform.OS === 'android' ? { initial: () => getInitialNotification(getMessaging()), opened: (l) => onNotificationOpenedApp(getMessaging(), l) } : null;
