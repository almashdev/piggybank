import 'server-only';
import { call } from '@/lib/db/repo';
import { readSid } from '@/lib/auth/cookie';
import { env } from '@/lib/server/env';
import { type Holder } from './account';

// Shared pieces of the mobile API (apps/piggybank-native): the refusal type, the body readers and the signed-in holder.
export const API_VERSION = 1;
export const MIN_BUILD = 1;
type Code = 'auth' | 'not_found' | 'refused' | 'rate' | 'bad_request' | 'update_app';
export class ApiRefusal extends Error { constructor(public code: Code, message: string, public status: number) { super(message); } }
export const bad = (m: string) => new ApiRefusal('bad_request', m, 400);
export const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
export const str = (v: unknown, max: number) => (typeof v === 'string' && v.length <= max ? v : '');

export async function holder(req: Request): Promise<Holder> {
  const m = /^Bearer ([\x21-\x7e]{36,200})$/.exec(req.headers.get('authorization') ?? '');
  const sid = m ? readSid(env.cookieSecret(), m[1]) : null;
  const h = sid ? await call<Omit<Holder, 'sid'> | null>('ch_session', { p_sid: sid }) : null;
  if (!sid || !h) throw new ApiRefusal('auth', 'Sign in again.', 401);
  return { ...h, sid };
}

