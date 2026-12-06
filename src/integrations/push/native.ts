import { pushSender, type PushSender as KitPushSender } from '@almash/kit/push';

// Phone alerts for the native app: Firebase when the service account is set; in tests (PB_FAKE_INTEGRATIONS) a fake that
// accepts every alert (a token starting "gone-" answers gone, "refuse-" refused); in production without the account the
// queue waits (docs/apps/native-publish.md says what to add).
export type NativePushSender = KitPushSender;
export function nativePushSender(): NativePushSender | null {
  return pushSender(process.env.FCM_SERVICE_ACCOUNT, { name: 'PiggyBank', color: '#FF4FA3' }, { fake: process.env.PB_FAKE_INTEGRATIONS === '1' });
}
