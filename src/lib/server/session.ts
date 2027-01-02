import 'server-only';
import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { clearSharedReads } from '@almash/kit/src/db/index.ts';
import { call } from '../db/repo.ts';
import { readSid, signSid, cookieOptions } from '../auth/cookie.ts';
import { sha256hex } from '../crypto/enc.ts';
import { ipNetwork } from '../device.ts';
import { env } from './env.ts';

export type Role = 'super_admin' | 'admin' | 'support' | 'growth';
export interface Session { sid: string; staff_id: string; email: string; name: string; role: Role;
  /** every role of the person, the first one first (0151): what they see and do is the union */
  roles: Role[]; aal: 'aal1' | 'aal2'; enrolled: boolean; expires_at: string }

/** The request's staff session, or null. One database read per request (React cache). */
export const getSession = cache(async (): Promise<Session | null> => {
  const jar = await cookies();
  let sid: string | null = null;
  try { sid = readSid(env.cookieSecret(), jar.get(env.cookieName())?.value); } catch { return null; }
  if (!sid) return null;
  return (await call<Session | null>('session_get', { p_sid: sid })) ?? null;
});

/** A signed-in page: no session goes to sign-in, a session without the second factor finishes it first. */
export async function requireStaff(next = '/staff'): Promise<Session> {
  const s = await getSession();
  if (!s) redirect(`/sign-in?next=${encodeURIComponent(next)}`);
  if (s.aal !== 'aal2') redirect(`/sign-in/second-factor?next=${encodeURIComponent(next)}`);
  return s;
}
export const isAdmin = (s: Pick<Session, 'role'>) => s.role === 'admin' || s.role === 'super_admin';
export async function requireAdmin(next = '/admin'): Promise<Session> {
  const s = await requireStaff(next);
  if (!isAdmin(s)) redirect('/staff');
  return s;
}

type Tier = 'staff' | 'admin' | 'super';
/** A read through the door. The database checks the session and the role again; the page guard above only routes. */
export async function read<T>(tier: Tier, name: string, p: Record<string, unknown> = {}): Promise<T> {
  const s = await getSession();
  if (!s) redirect('/sign-in');
  return call<T>('door', { p_sid: s.sid, p_call: `${tier}_read`, p_name: name, p });
}
export async function write<T>(tier: Tier, name: string, p: Record<string, unknown> = {}): Promise<T> {
  const s = await getSession();
  if (!s) redirect('/sign-in');
  const r = await call<T>('door', { p_sid: s.sid, p_call: `${tier}_do`, p_name: name, p });
  clearSharedReads();   // what a save changed is read again by the next visitor
  return r;
}

export async function setSessionCookie(sid: string) {
  (await cookies()).set(env.cookieName(), signSid(env.cookieSecret(), sid), { ...cookieOptions, secure: env.secureCookie() });
}
export async function clearSessionCookie() {
  (await cookies()).set(env.cookieName(), '', { ...cookieOptions, secure: env.secureCookie(), maxAge: 0 });
}

/** A salted hash of the caller's network (an IPv6 line is one network): keys never hold the address itself. */
export async function ipHash(): Promise<string> {
  const h = await headers();
  const ip = h.get('cf-connecting-ip') || 'unknown';
  return sha256hex(`${env.ipSalt()}:${ipNetwork(ip)}`).slice(0, 32);
}
export async function userAgent(): Promise<string> {
  return ((await headers()).get('user-agent') ?? '').slice(0, 300);
}
export { safeNext } from '@/lib/safe-next';

/** The academy opens only after the staff agreement of the current version is signed (setting staff_agreement_required). */
export async function requireAgreement(): Promise<void> {
  const a = await read<{ required: boolean; signed: boolean }>('staff', 'agreement');
  if (a.required && !a.signed) redirect('/staff/agreement');
}
