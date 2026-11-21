import { parseKey } from '../crypto/enc.ts';
import { COOKIE } from '../auth/cookie.ts';

// Server settings from the environment (the env file on the server, 0600 root). Read lazily so a build
// needs none of them; a missing secret fails the request that needs it (fail closed), never falls back to a default.
const need = (name: string): string => {
  const v = process.env[name];
  if (!v || v.length < 16) throw new Error(`${name} is not set`);
  return v;
};
let keyCache: Buffer | null = null;
export const env = {
  origin: () => (process.env.APP_URL ?? 'https://piggybank.cards').replace(/\/+$/, ''),
  cookieSecret: () => need('PB_COOKIE_SECRET'),
  ipSalt: () => need('PB_IP_SALT'),
  keyEnc: (): Buffer => (keyCache ??= parseKey(process.env.PB_KEY_ENC, 'PB_KEY_ENC')),
  /** local development over http only: browsers refuse __Host- cookies without Secure */
  cookieName: () => (process.env.PB_DEV_INSECURE_COOKIE === '1' ? 'pb_staff_dev' : COOKIE),
  secureCookie: () => process.env.PB_DEV_INSECURE_COOKIE !== '1',
  tickSecret: () => process.env.TICK_SECRET ?? '',
  telegramToken: () => process.env.TELEGRAM_BOT_TOKEN ?? '',
  telegramWebhookSecret: () => process.env.TELEGRAM_WEBHOOK_SECRET ?? '',
  /** read at run time (never NEXT_PUBLIC_, which Next inlines at build) */
  turnstileSiteKey: () => process.env.TURNSTILE_SITE_KEY || undefined,
  turnstileSecret: () => process.env.TURNSTILE_SECRET_KEY || undefined,
  emailFrom: () => process.env.EMAIL_FROM ?? 'PiggyBank <hello@piggybank.cards>',
  fake: () => process.env.PB_FAKE_INTEGRATIONS === '1'
};
