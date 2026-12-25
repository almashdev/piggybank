import { useCallback, useEffect, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import * as Haptics from 'expo-haptics';

// The site's soft cue when a new alert arrives, and its sound switch (one choice per phone). The phone buzzes
// while the app is open. The banner is the phone alert itself (src/push.ts), which keeps the person's quiet hours: a banner made
// here too would show the same alert twice. A failed read changes nothing.
const KEY = 'piggybank.staff.sound';
export async function soundOn(): Promise<boolean> { return (await SecureStore.getItemAsync(KEY)) !== '0'; }
export function useSound(): [boolean, (on: boolean) => void] {
  const [on, set] = useState(true);
  useEffect(() => { void soundOn().then(set); }, []);
  const change = useCallback((v: boolean) => { set(v); void SecureStore.setItemAsync(KEY, v ? '1' : '0'); }, []);
  return [on, change];
}
export async function alertCue(): Promise<void> {
  if (!(await soundOn())) return;
  await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
}
