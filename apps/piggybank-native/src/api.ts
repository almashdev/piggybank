// The PiggyBank API client (server contract: src/server/mobile.ts in the site, /api/m/v1). Pure TypeScript: no React Native
// import, so it runs under node --test. The token is passed in; storage is session.ts's job.

import { askedFirst } from '@almash/kit/native-app/row-first';
import type { Challenge, Solved } from './pow.ts';

export const API_VERSION = 1;
export type ApiError = { ok: false; error: string; code: 'auth' | 'not_found' | 'refused' | 'rate' | 'bad_request' | 'update_app' | 'offline' };
export type Answer<T> = { ok: true; data: T } | ApiError;

export interface Me { id: string; email: string; terms_ok: boolean; has_telegram: boolean; read_only: boolean; deletion_requested: boolean }
export interface CardView { card: { ref: string; status: string; last4?: string; balance?: string; currency?: string } | null; routes: Array<Record<string, unknown>>; as_of: string | null; stale: boolean; reason: string | null }
export interface Update { id: number; title: string; body: string; link: string; urgent: boolean; at: string; read: boolean }
export interface Meta { version: number; min_build: number; site: string; help: string; privacy: string; terms: string; delete_account: string; store?: { ios: string | null; android: string }; test?: boolean; /** absent from an older site */ evidence?: { files: number; mb: number } }
export interface NotifyTopic { topic: string; locked_note: string | null; email: boolean; push: boolean; telegram: boolean }
export interface NotifyPrefs { frequency: 'instant' | 'daily' | 'weekly'; quiet_from: number | null; quiet_to: number | null; tz: string; topics: NotifyTopic[] }

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{ status: number; json: () => Promise<unknown> }>;

export function createApi(base: string, build: number, getToken: () => Promise<string | null>, f: Fetch = fetch as unknown as Fetch) {
  async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<Answer<T>> {
    const token = await getToken();
    const headers: Record<string, string> = { accept: 'application/json', 'x-pb-build': String(build) };
    if (token) headers.authorization = `Bearer ${token}`;
    if (body !== undefined) headers['content-type'] = 'application/json';
    try {
      const r = await f(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      const j = (await r.json().catch(() => null)) as Answer<T> | null;
      if (j && typeof j === 'object' && 'ok' in j) return j.ok && method === 'GET' ? { ...j, data: askedFirst(j.data) } : j;
      return { ok: false, code: 'refused', error: 'Something went wrong. Try again.' };
    } catch {
      return { ok: false, code: 'offline', error: 'No connection. Check your signal and try again.' };
    }
  }
  return {
    meta: () => call<Meta>('GET', '/meta'),
    challenge: () => call<Challenge>('GET', '/auth/challenge'),
    sendLink: (email: string, check?: Solved | null) => call<{ sent: boolean }>('POST', '/auth/link', { email, ...check }),
    exchange: (token: string) => call<{ token: string; expires_in_days: number }>('POST', '/auth/exchange', { token }),
    signOut: (pushToken?: string | null) => call<Record<string, never>>('POST', '/auth/sign-out', pushToken ? { push_token: pushToken } : {}),
    /** The links of an address change: the new address confirms (token), the old one stops it (stop). */
    emailChange: (b: { token: string } | { stop: string }) => call<{ say: string; waiting?: boolean }>('POST', '/auth/email', b),
    me: () => call<Me>('GET', '/me'),
    card: () => call<CardView>('GET', '/card'),
    updates: (markRead = false) => call<{ unread: number; rows: Update[] }>('GET', `/updates${markRead ? '?mark_read=1' : ''}`),
    notifications: () => call<NotifyPrefs>('GET', '/notifications'),
    saveNotifications: (b: { frequency: string; quiet_from: string; quiet_to: string; prefs: Record<string, boolean> }) => call<Record<string, never>>('POST', '/notifications', b),
    termsAck: () => call<Record<string, never>>('POST', '/terms/ack', {}),
    support: (body: string) => call<Record<string, never>>('POST', '/support', { body }),
    pushRegister: (token: string, platform: 'ios' | 'android', device: string) => call<Record<string, never>>('POST', '/push', { token, platform, device }),
    pushRemove: (token: string | null) => call<Record<string, never>>('POST', '/push/remove', { token }),
    pushTest: () => call<{ n: number }>('POST', '/push/test', {})
  };
}
export type Api = ReturnType<typeof createApi>;
