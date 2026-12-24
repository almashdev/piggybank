import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';

// The site's soft cue when a new alert arrives, and its sound switch (one choice per phone). The phone gives a tap and a
// banner while the app is open; the switch turns both off. A failed read changes nothing.
const KEY = 'piggybank.staff.sound';
export async function soundOn(): Promise<boolean> { return (await SecureStore.getItemAsync(KEY)) !== '0'; }
export function useSound(): [boolean, (on: boolean) => void] {
  const [on, set] = useState(true);
  useEffect(() => { void soundOn().then(set); }, []);
  const change = useCallback((v: boolean) => { set(v); void SecureStore.setItemAsync(KEY, v ? '1' : '0'); }, []);
  return [on, change];
}
export async function alertCue(title: string): Promise<void> {
  if (!(await soundOn())) return;
  await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  const p = await Notifications.getPermissionsAsync().catch(() => null);
  if (p?.granted) await Notifications.scheduleNotificationAsync({ content: { title: 'PiggyBank team', body: title }, trigger: Platform.OS === 'android' ? { channelId: 'alerts' } : null }).catch(() => {});
}
