import { parseFcmAccount, sendFcm, type FcmDue, type FcmOutcome } from '@/lib/push/fcm';

// Phone alerts for the native app: Firebase when the service account is set; in tests (PB_FAKE_INTEGRATIONS) a fake that
// accepts every alert (a token starting "gone-" answers gone, "refuse-" refused); in production without the account the
// queue waits (docs/apps/native-publish.md says what to add).
export interface NativePushSender { name: 'fcm' | 'fake'; send(d: FcmDue): Promise<FcmOutcome> }
export function nativePushSender(): NativePushSender | null {
  const acc = parseFcmAccount(process.env.FCM_SERVICE_ACCOUNT);
  if (acc) return { name: 'fcm', send: (d) => sendFcm(d, acc) };
  if (process.env.PB_FAKE_INTEGRATIONS !== '1') return null;
  return { name: 'fake', send: async (d) => (d.token.startsWith('gone-') ? { outcome: 'gone' } : d.token.startsWith('refuse-') ? { outcome: 'refused', error: '400 INVALID_ARGUMENT' } : { outcome: 'sent' }) };
}
