import { createHash } from 'node:crypto';

// The limits of the mobile API (pure, so node --test covers them). A caller with a session token we signed is counted by that
// session: phones behind one mobile carrier or one office share an address and must not use up each other's allowance. A
// caller without one is counted by address. Sign-in tries are always counted by address, whatever token comes with them.
const SIGN_IN = /^POST \/(?:auth\/(?:link|exchange|password|recover|email|tg\/(?:start|finish))|staff\/(?:sign-in|second-factor)|investor\/(?:sign-in|use-link))$/;
export function rateKey(route: string, sid: string | null, ip: string): { key: string; max: number } {
  if (SIGN_IN.test(route)) return { key: `m:in:${ip}`, max: 20 };
  return sid ? { key: `m:s:${createHash('sha256').update(sid).digest('hex').slice(0, 32)}`, max: 240 } : { key: `m:${ip}`, max: 240 };
}
/** Where "Open the store" on the update screen goes. The iPhone address needs the number Apple gives the app record. */
export const STORE_LINKS = (iosId: string | undefined) => ({ ios: iosId && /^\d{6,12}$/.test(iosId) ? `https://apps.apple.com/app/id${iosId}` : null, android: 'https://play.google.com/store/apps/details?id=cards.piggybank.app' });
