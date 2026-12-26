import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import { PermissionsAndroid, Platform } from 'react-native';
import { deleteToken, getMessaging, getToken, onTokenRefresh, registerDeviceForRemoteMessages } from '@react-native-firebase/messaging';
import { api, door, platform } from './session';
import { CATEGORIES } from './alerts';

// Phone alerts: the site sends through Firebase Cloud Messaging on both platforms (iPhone through APNs with the key in
// Firebase), so the app registers its FCM token, never the raw APNs one. The topics and quiet hours are the person's
// notification choices on the server. An alert always carries its title and words: the buttons are extra.
const ON = 'piggybank.alerts';
export async function prepareAlerts(): Promise<void> {
  Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: true }) });
  // the server names this channel in every message (channel_id): without it Android files the alert under "Miscellaneous"
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('alerts', { name: 'Card and account alerts', description: 'Payments, top-ups, replies and security', importance: Notifications.AndroidImportance.HIGH, lightColor: '#FF4FA3', lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE });
  // alerts that can wait (points, news): in the list, without a sound, at any hour (src/server/mobile-push.ts hushed)
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('quiet', { name: 'News and points', description: 'They arrive without a sound', importance: Notifications.AndroidImportance.LOW, lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE });
  for (const c of CATEGORIES) await Notifications.setNotificationCategoryAsync(c.id, c.actions.map((a) => ({ identifier: a.id, buttonTitle: a.title, options: { opensAppToForeground: a.opens, isDestructive: a.danger, isAuthenticationRequired: false } })));
}
async function fcmToken(): Promise<string> {
  if (platform === 'ios') await registerDeviceForRemoteMessages(getMessaging());
  return getToken(getMessaging());
}
const device = () => Device.modelName ?? 'Phone';
/** This phone's address for alerts and for the widget; null on a Simulator or with no alert service. */
export const phoneToken = (): Promise<string | null> => (Device.isDevice ? fcmToken().catch(() => null) : Promise.resolve(null));
/** Whether this phone shows alerts: the phone allows them and the person has not stopped them here. */
export async function alertsState(): Promise<'on' | 'off' | 'blocked'> {
  const p = await Notifications.getPermissionsAsync().catch(() => null);
  if (!p) return 'off';
  if (!p.granted) return p.canAskAgain === false ? 'blocked' : 'off';
  return (await SecureStore.getItemAsync(ON).catch(() => null)) === '1' ? 'on' : 'off';
}
async function allowed(): Promise<boolean> {
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  if (cur.canAskAgain === false && platform === 'ios') return false;
  if (Platform.OS === 'android' && Number(Platform.Version) >= 33) return (await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS')) === 'granted';
  return (await Notifications.requestPermissionsAsync()).granted;
}
export async function turnOnAlerts(): Promise<{ ok: boolean; message: string }> {
  if (!Device.isDevice) return { ok: false, message: 'Alerts work on a phone, not a simulator.' };
  if (!(await allowed())) return { ok: false, message: 'Alerts are off for PiggyBank in your phone settings. Turn them on there, then try again.' };
  const t = await phoneToken();
  if (!t) return { ok: false, message: 'This phone could not reach the alert service. Try again in a minute.' };
  const r = await api.pushRegister(t, platform, device());
  if (!r.ok) return { ok: false, message: r.error };
  await SecureStore.setItemAsync(ON, '1').catch(() => undefined);
  await api.pushTest();   // the first alert proves the road works end to end
  return { ok: true, message: 'Alerts are on for this phone. A test alert is on its way.' };
}
let stopRefresh: (() => void) | null = null;
/** Re-register on every start and whenever Firebase rotates the token, so alerts never stop silently. A phone where the person stopped them stays quiet. */
export async function refreshAlerts(): Promise<void> {
  if ((await alertsState()) !== 'on') return;
  const t = await phoneToken();
  if (t) await api.pushRegister(t, platform, device());
  stopRefresh?.();
  stopRefresh = onTokenRefresh(getMessaging(), (n) => { void api.pushRegister(n, platform, device()); });
}
export async function turnOffAlerts(): Promise<boolean> {
  stopRefresh?.(); stopRefresh = null;
  await SecureStore.setItemAsync(ON, '0').catch(() => undefined);
  return (await api.pushRemove(await phoneToken())).ok;
}
/** Customer sign-out: this phone leaves the person's alerts with the session, shown alerts are cleared, and the token is thrown away when no team member needs it. */
export async function endAlerts(teamStays: boolean): Promise<void> {
  stopRefresh?.(); stopRefresh = null;
  const t = await phoneToken();
  await api.signOut(t).catch(() => null);
  await SecureStore.deleteItemAsync(ON).catch(() => undefined);
  await Notifications.dismissAllNotificationsAsync().catch(() => undefined);
  await Notifications.setBadgeCountAsync(0).catch(() => undefined);
  if (t && !teamStays) await deleteToken(getMessaging()).catch(() => undefined);
}

let stopStaffRefresh: (() => void) | null = null;
/** The team's phone alerts: after a team sign-in the phone registers (the person is asked once), and again whenever Firebase rotates the token. */
export async function registerStaffAlerts(): Promise<void> {
  if (!Device.isDevice || !(await allowed())) return;
  const t = await phoneToken();
  if (t) await door.pushRegister(t, platform, device());
  stopStaffRefresh?.();
  stopStaffRefresh = onTokenRefresh(getMessaging(), (n) => { void door.pushRegister(n, platform, device()); });
}
/** Team sign-out: this phone stops getting team alerts (call before the session ends). */
export async function removeStaffAlerts(): Promise<void> {
  stopStaffRefresh?.(); stopStaffRefresh = null;
  await door.pushRemove(await phoneToken());
}
