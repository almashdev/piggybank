import 'server-only';
import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { call } from '@/lib/db/repo';
import { LastGood } from '@almash/kit/src/platform/last-good.ts';
import { ipHash } from '@/lib/server/session';
import { env } from '@/lib/server/env';
import { hmacHex, safeEqual } from '@/lib/crypto/enc';
import { sharedVersion } from '@almash/kit/src/db/index.ts';

export interface PublicSettings { brand_name?: string; telegram_bot?: string; support_email?: string; legal_entity?: string; postal_address?: string; games_on?: boolean; game_title?: string; chat_on?: boolean; chat_greeting?: string; reviews_on?: boolean; push_on?: boolean; card_evidence_max_mb?: number; card_evidence_max_files?: number; card_physical_usd?: number }
export interface Fact { label: string; value: string; source: string; as_of: string; subject?: string }

// Public reads are cached a minute and keep a last good copy: a database blip shows slightly old facts, never an error.
const copies = new LastGood<unknown>();
const fetched = new Map<string, { at: number; seen: number; data: unknown }>();
// A read that failed is quiet for the visitor but not for the team (REQ-542): one site error a minute per read, naming the read
// and what the page showed, with no error text (it could carry a value).
const reported = new Map<string, number>();
function readFailed(key: string, shown: 'last good copy' | 'fallback'): void {
  if (Date.now() - (reported.get(key) ?? 0) < 60_000) return;
  reported.set(key, Date.now());
  void call('site_error_log', { p: { kind: 'server', path: '/', message: `Public read ${key} failed: the page showed the ${shown}` } }).catch(() => undefined);
}
async function fresh<T>(key: string, load: () => Promise<T>, fallback: T, ttlMs = 60_000): Promise<T> {
  const have = fetched.get(key), seen = sharedVersion();
  if (have && have.seen === seen && Date.now() - have.at < ttlMs) return have.data as T;
  const r = await copies.get(key, load);
  if (!r) { readFailed(key, 'fallback'); return fallback; }
  if (r.stale) readFailed(key, 'last good copy');
  if (!r.stale) fetched.set(key, { at: Date.now(), seen, data: r.data });
  return r.data as T;
}
export const publicSettings = cache(() => fresh<PublicSettings>('settings', () => call<PublicSettings>('public_settings'), {}));
/** How many evidence files one dispute takes, and how large one may be. */
export const evidenceLimits = async () => { const s = await publicSettings(); return { files: Number(s.card_evidence_max_files) || 5, mb: Number(s.card_evidence_max_mb) || 10 }; };
export const ownFacts = cache(() => fresh<Fact[]>('own', () => call<Fact[]>('own_facts'), []));
export const cached = fresh;

export const VID_COOKIE = 'pb_v';
/** The visitor key: the first-party cookie when the visitor accepted it, else nothing (the beacon then uses a daily hash). */
export async function visitorId(): Promise<string | null> {
  const v = (await cookies()).get(VID_COOKIE)?.value;
  return v && /^[A-Za-z0-9_-]{8,64}$/.test(v) ? v : null;
}
/** A key for visitors without the cookie: a salted hash of address and browser that changes every day. */
export async function dailyKey(): Promise<string> {
  const h = await headers();
  return `d${hmacHex(env.ipSalt(), `${await ipHash()}:${h.get('user-agent') ?? ''}:${new Date().toISOString().slice(0, 10)}`).slice(0, 31)}`;
}

/** Unsubscribe links carry the address and an HMAC, so nobody can unsubscribe someone else by guessing. */
export const unsubToken = (email: string) => hmacHex(env.cookieSecret(), `unsub:${email.toLowerCase()}`).slice(0, 32);
export const unsubOk = (email: string, token: string) => safeEqual(unsubToken(email), token);
export const unsubUrl = (email: string) => `${env.origin()}/unsubscribe?e=${encodeURIComponent(email)}&t=${unsubToken(email)}`;
/** Status updates by email: the confirm and the stop link, each with its own HMAC over the address. */
export const statusSubOk = (email: string, what: 'confirm' | 'stop', token: string) => safeEqual(statusSubToken(email, what), token);
const statusSubToken = (email: string, what: 'confirm' | 'stop') => hmacHex(env.cookieSecret(), `status:${what}:${email.toLowerCase()}`).slice(0, 32);
export const statusSubUrl = (email: string, what: 'confirm' | 'stop') => `${env.origin()}/status/updates?do=${what}&e=${encodeURIComponent(email)}&t=${statusSubToken(email, what)}`;
