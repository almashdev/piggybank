import 'server-only';
import { call } from '@/lib/db/repo';
import { readSid } from '@/lib/auth/cookie';
import { env } from '@/lib/server/env';
import type { Saved } from './uploads';
import { clientSeen, deviceHash, type Holder } from './account';

// Shared pieces of the mobile API (apps/piggybank-native): the refusal type, the body readers and the signed-in holder.
export const API_VERSION = 1;
export const MIN_BUILD = 1;
type Code = 'auth' | 'not_found' | 'refused' | 'rate' | 'bad_request' | 'update_app';
export class ApiRefusal extends Error { constructor(public code: Code, message: string, public status: number) { super(message); } }
export const bad = (m: string) => new ApiRefusal('bad_request', m, 400);
export const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
export const str = (v: unknown, max: number) => (typeof v === 'string' && v.length <= max ? v : '');

/** The file of a call: a form with `file`, or base64 text from an app version before that. Empty when there is none. */
export async function sentFile(body: Record<string, unknown>, text: unknown): Promise<Uint8Array> {
  return body.file instanceof File ? new Uint8Array(await body.file.arrayBuffer()) : new Uint8Array(Buffer.from(typeof text === 'string' ? text : '', 'base64'));
}
/** The answer of a save that runs once (uploads.ts), as this API says it. */
export function savedSay(r: Saved): string {
  if ('error' in r) throw r.status === 400 ? bad(r.error) : new ApiRefusal('refused', r.error, r.status);
  return r.ok;
}

/** After every sign-in in the app: names the phone in the session list. `x-pb-install` is a random value the app keeps (32 to 64 url-safe characters), so a known phone raises no alert. */
export async function appSeen(req: Request, sid: string): Promise<void> {
  const c = await clientSeen(true);
  await call('ch_session_seen', { p_sid: sid, p_hash: deviceHash(req.headers.get('x-pb-install')), p_device: c.device, p_place: c.place }).catch(() => undefined);
}

export async function holder(req: Request): Promise<Holder> {
  const m = /^Bearer ([\x21-\x7e]{36,200})$/.exec(req.headers.get('authorization') ?? '');
  const sid = m ? readSid(env.cookieSecret(), m[1]) : null;
  const h = sid ? await call<Omit<Holder, 'sid'> | null>('ch_session', { p_sid: sid }) : null;
  if (!sid || !h) throw new ApiRefusal('auth', 'Sign in again.', 401);
  return { ...h, sid };
}
/** The person themselves: a team member's read-only view changes nothing. */
export async function owner(req: Request): Promise<Holder> {
  const h = await holder(req);
  if (h.view_as) throw new ApiRefusal('refused', 'This is a read-only view. Nothing was changed.', 403);
  return h;
}

