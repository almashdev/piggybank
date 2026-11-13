import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { call } from '@/lib/db/repo';
import { readSid, signSid } from '@/lib/auth/cookie';
import { hmacHex } from '@/lib/crypto/enc';
import { env } from '@/lib/server/env';
import { issuerFor, type Card, type TopUpRoute } from '@/integrations/issuer';

export const ACCT_COOKIE = () => (env.secureCookie() ? '__Host-pb_acct' : 'pb_acct_dev');
export interface Holder { sid: string; id: string; email: string; issuer_ref: string | null; terms_ok: boolean; deletion_requested: boolean; has_password: boolean; telegram: boolean; view_as: boolean }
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
export async function setHolderCookie(sid: string, maxAge = 30 * 86400) {
  (await cookies()).set(ACCT_COOKIE(), signSid(env.cookieSecret(), sid), { httpOnly: true, secure: env.secureCookie(), sameSite: 'lax', path: '/', maxAge });
}
export async function clearHolderCookie() {
  (await cookies()).set(ACCT_COOKIE(), '', { httpOnly: true, secure: env.secureCookie(), sameSite: 'lax', path: '/', maxAge: 0 });
}

export interface CardView { card: Card | null; routes: TopUpRoute[]; asOf: string | null; stale: boolean; reason?: string }
/** The card as the issuer has it now, masked. When the issuer does not answer, the last good copy with its time. */
export async function loadCard(h: Holder): Promise<CardView> {
  const st = await issuerState();
  const issuer = issuerFor(st.mode, st.fake_down);
  if (!issuer) return { card: null, routes: [], asOf: null, stale: false, reason: 'off' };
  // a read-only view by an Admin never loads card data: staff pages hold none
  if (h.view_as) return { card: null, routes: [], asOf: null, stale: false, reason: 'view_as' };
  try {
    const card = await issuer.cardFor(h.email, h.issuer_ref);
    if (!card) return { card: null, routes: [], asOf: null, stale: false, reason: 'none' };
    await call('ch_snapshot_put', { p_sid: h.sid, p_data: card, p_issuer_ref: card.ref });
    return { card, routes: await issuer.topUpRoutes(card.ref), asOf: new Date().toISOString(), stale: false };
  } catch {
    const last = await call<{ data: Card; fetched_at: string } | null>('ch_snapshot_get', { p_sid: h.sid }).catch(() => null);
    return { card: last?.data ?? null, routes: [], asOf: last?.fetched_at ?? null, stale: true, reason: 'down' };
  }
}

/** Telegram sign-in: the browser's secret and the bot token live in two short cookies on /account only. */
export const TG_BROWSER = 'pb_tgl', TG_TOKEN = 'pb_tgt';
/** The 6-digit code the sign-in page shows: derived from the browser's secret, so only that browser can show it. */
export const tgCode = (browserSecret: string) => (parseInt(hmacHex(env.cookieSecret(), `tgcode:${browserSecret}`).slice(0, 8), 16) % 1_000_000).toString().padStart(6, '0');
