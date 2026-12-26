import { parseFcmAccount, pushSender, sendFcm, sendFcmLive, type PushSender as KitPushSender } from '@almash/kit/push';
import { categoryOf, hushed, withButtons } from '@/server/mobile-push';

// Phone alerts for the native app: Firebase when the service account is set; in tests (PB_FAKE_INTEGRATIONS) a fake that
// accepts every alert (a token starting "gone-" answers gone, "refuse-" refused); in production without the account the
// queue waits (docs/apps/native-publish.md says what to add). The kit builds the message; the buttons are added on its way out.
export type NativePushSender = KitPushSender;
// refresh: an alert also wakes the closed app for a moment, so its widget is read again
const BRAND = { name: 'PiggyBank', color: '#FF4FA3', refresh: true };
export function nativePushSender(): NativePushSender | null {
  const acc = parseFcmAccount(process.env.FCM_SERVICE_ACCOUNT);
  if (!acc) return pushSender(null, BRAND, { fake: process.env.PB_FAKE_INTEGRATIONS === '1' });
  return { name: 'fcm', send: (d) => sendFcm(d, acc, BRAND, async (url, init) => {
    if (!String(url).endsWith('/messages:send')) return fetch(url, init);
    return fetch(url, { ...init, body: JSON.stringify(hushed(withButtons(JSON.parse(String(init?.body)), categoryOf(d.payload), d.platform, process.env.APP_ANDROID_ALERT_BUTTONS === '1'), (d.payload as { quiet?: unknown } | null)?.quiet === true)) });
  }), sendLive: (d) => sendFcmLive(d, acc) };
}
