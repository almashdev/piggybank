import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import messaging from '@react-native-firebase/messaging';
import { api, door, platform } from './session';

// Phone alerts: the site sends through Firebase Cloud Messaging on both platforms (@almash/kit/push; iPhone through
// APNs with the key in Firebase), so the app registers its FCM token, never the raw APNs one. The topics and quiet hours
// are the person's notification choices on the server. Standard file from the kit (node_modules/@almash/kit/bin/native-app-scaffold.mjs).
Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: true }) });

async function fcmToken(): Promise<string> {
  if (platform === 'ios') await messaging().registerDeviceForRemoteMessages();
  return messaging().getToken();
}
const device = () => Device.modelName ?? 'Phone';

export async function turnOnAlerts(): Promise<{ ok: boolean; message: string }> {
  if (!Device.isDevice) return { ok: false, message: 'Alerts work on a phone, not a simulator.' };
  const cur = await Notifications.getPermissionsAsync();
  const p = cur.granted ? cur : await Notifications.requestPermissionsAsync();
  if (!p.granted) return { ok: false, message: 'Alerts are off for PiggyBank in your phone settings. Turn them on there, then try again.' };
  const r = await api.pushRegister(await fcmToken(), platform, device());
  if (!r.ok) return { ok: false, message: r.error };
  await api.pushTest();   // the first alert proves the road works end to end
  return { ok: true, message: 'Alerts are on for this phone. A test alert is on its way.' };
}
let stopRefresh: (() => void) | null = null;
/** Re-register on every start and whenever Firebase rotates the token, so alerts never stop silently. */
export async function refreshAlerts(): Promise<void> {
  const p = await Notifications.getPermissionsAsync();
  if (p.granted && Device.isDevice) await api.pushRegister(await fcmToken(), platform, device());
  stopRefresh?.();
  stopRefresh = messaging().onTokenRefresh((t) => { void api.pushRegister(t, platform, device()); });
}
export async function turnOffAlerts(): Promise<void> {
  const t = Device.isDevice ? await fcmToken().catch(() => null) : null;
  await api.pushRemove(t);
}

let stopStaffRefresh: (() => void) | null = null;
/** The team's phone alerts: after a team sign-in the phone registers (the person is asked once), and again whenever Firebase rotates the token. */
export async function registerStaffAlerts(): Promise<void> {
  if (!Device.isDevice) return;
  const cur = await Notifications.getPermissionsAsync();
  const p = cur.granted || !cur.canAskAgain ? cur : await Notifications.requestPermissionsAsync();
  if (!p.granted) return;
  await door.pushRegister(await fcmToken(), platform, device());
  stopStaffRefresh?.();
  stopStaffRefresh = messaging().onTokenRefresh((t) => { void door.pushRegister(t, platform, device()); });
}
/** Team sign-out: this phone stops getting team alerts (call before the session ends). */
export async function removeStaffAlerts(): Promise<void> {
  stopStaffRefresh?.(); stopStaffRefresh = null;
  const t = Device.isDevice ? await fcmToken().catch(() => null) : null;
  await door.pushRemove(t);
}
