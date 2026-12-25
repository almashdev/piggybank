import 'server-only';
import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { call } from '@/lib/db/repo';
import { readSid, signSid } from '@/lib/auth/cookie';
import { hmacHex, randomToken, sha256hex } from '@/lib/crypto/enc';
import { env } from '@/lib/server/env';
import { deviceName, placeName } from '@/lib/device';
import { accountPath } from '@/features/card/links';

export const ACCT_COOKIE = () => (env.secureCookie() ? '__Host-pb_acct' : 'pb_acct_dev');
export interface Holder { sid: string; id: string; email: string | null; telegram_username?: string | null; tier?: string; pin_set?: boolean; issuer_ref: string | null; terms_ok: boolean; deletion_requested: boolean; delete_due_at?: string | null; has_password: boolean; telegram: boolean; view_as: boolean }
export interface AccountOptions { password: boolean; telegram: boolean; bot: string | null }
export const accountOptions = cache(async (): Promise<AccountOptions> => { try { return await call<AccountOptions>('account_options'); } catch { return { password: false, telegram: false, bot: null }; } });
export interface IssuerState { mode: 'off' | 'fake' | 'live'; fake_down: boolean; terms_version: string }
export const issuerState = cache(async (): Promise<IssuerState> => { try { return await call<IssuerState>('issuer_state'); } catch { return { mode: 'off', fake_down: false, terms_version: '' }; } });

/** The signed-in cardholder, or null. The cookie holds a signed session id; the database decides if it is live. */
export const getHolder = cache(async (): Promise<Holder | null> => {
  let sid: string | null = null;
  try { sid = readSid(env.cookieSecret(), (await cookies()).get(ACCT_COOKIE())?.value); } catch { return null; }
  if (!sid) return null;
  const h = await call<Omit<Holder, 'sid'> | null>('ch_session', { p_sid: sid });
  return h ? { ...h, sid } : null;
});
export async function setHolderCookie(sid: string, maxAge = 30 * 86400, device = true) {
  const jar = await cookies();
  jar.set(ACCT_COOKIE(), signSid(env.cookieSecret(), sid), { httpOnly: true, secure: env.secureCookie(), sameSite: 'lax', path: '/', maxAge });
  if (device) await deviceSeen(sid);
}
/** What the session list and the "new sign-in" alert call this browser and its place. */
export async function clientSeen(app = false): Promise<{ device: string; place: string | null }> {
  const h = await headers();
  return { device: deviceName(h.get('user-agent'), app), place: placeName(h.get('cf-ipcountry')) };
}
/** The database's mark of a browser or an installed app: a keyed hash, never the value itself. */
export const deviceHash = (v: string | null | undefined): string | null => (v && /^[A-Za-z0-9_-]{32,64}$/.test(v) ? hmacHex(env.cookieSecret(), `device:${v}`) : null);
/** The mark this browser already has, or null. */
export async function knownDevice(): Promise<string | null> { return deviceHash((await cookies()).get(DEVICE_COOKIE())?.value); }
/** The device signal: a random device cookie of this browser, kept two years. It names the browser in the session list,
 *  tells a known browser from a new one and feeds the self-referral check; a staff "view as" never records one. */
const DEVICE_COOKIE = () => (env.secureCookie() ? '__Host-pb_dev' : 'pb_dev_dev');
async function deviceSeen(sid: string) {
  try {
    const jar = await cookies();
    let v = jar.get(DEVICE_COOKIE())?.value ?? '';
    if (!/^[A-Za-z0-9_-]{32,64}$/.test(v)) { v = randomToken(24); jar.set(DEVICE_COOKIE(), v, { httpOnly: true, secure: env.secureCookie(), sameSite: 'lax', path: '/', maxAge: 730 * 86400 }); }
    const c = await clientSeen();
    await call('ch_session_seen', { p_sid: sid, p_hash: deviceHash(v), p_device: c.device, p_place: c.place });
  } catch { /* the signal never blocks a sign-in */ }
}
export async function clearHolderCookie() {
  (await cookies()).set(ACCT_COOKIE(), '', { httpOnly: true, secure: env.secureCookie(), sameSite: 'lax', path: '/', maxAge: 0 });
}

/** A read for the signed-in cardholder (app.ch_get): the database checks the session again. */
export async function hGet<T>(h: Holder, op: string, p: Record<string, unknown> = {}): Promise<T> { return call<T>('ch_get', { p_sid: h.sid, p_op: op, p }); }
/** A write (app.ch_do). A PIN, when the action needs one, travels in p.pin and is checked by the database. */
export async function hDo<T>(h: Holder, op: string, p: Record<string, unknown> = {}): Promise<T> { return call<T>('ch_do', { p_sid: h.sid, p_op: op, p }); }

/** Telegram sign-in: the browser's secret and the bot token live in two short cookies on /account only. */
export const TG_BROWSER = 'pb_tgl', TG_TOKEN = 'pb_tgt';
/** The 6-digit code the sign-in page shows: derived from the browser's secret, so only that browser can show it. */
export const tgCode = (browserSecret: string) => (parseInt(hmacHex(env.cookieSecret(), `tgcode:${browserSecret}`).slice(0, 8), 16) % 1_000_000).toString().padStart(6, '0');

/** Where a sign-in ends: the account page the person asked for first (proxy.ts keeps it), or the account. */
export async function afterSignIn(): Promise<string> {
  const jar = await cookies(), to = accountPath(jar.get('pb_next')?.value);
  if (jar.has('pb_next')) jar.set('pb_next', '', { path: '/account', maxAge: 0 });
  return to;
}

/** Set in the browser that asks for a sign-in link: the hash of the link's token, so the page behind the link knows its own. */
export const LINK_COOKIE = 'pb_lnk';
/** What the page behind a link may show before its button is pressed: whose link it is (masked), or null when it is spent. */
export async function linkPeek(kind: 'login' | 'tg' | 'email' | 'email_stop', token: string | undefined): Promise<string | null> {
  if (!token || !/^[A-Za-z0-9_-]{20,80}$/.test(token)) return null;
  return (await call<{ who: string } | null>('ch_link_peek', { p_kind: kind, p_hash: sha256hex(token) }).catch(() => null))?.who ?? null;
}
