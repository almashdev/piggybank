// The launch data Telegram gives an app opened inside it ("initData"), checked on the server: signed by Telegram with a
// key made from the bot's token, so nobody else can write it. How old it may be is checked here and again in the database.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export interface WebAppUser { id: number; username: string | null; first_name: string | null }
export type InitData = { ok: true; user: WebAppUser; auth_at: number; hash: string } | { ok: false; why: 'missing' | 'forged' | 'old' };
export const MAX_AGE = 3600;
const secret = (token: string) => createHmac('sha256', 'WebAppData').update(token).digest();
const checkString = (q: URLSearchParams) => [...q].filter(([k]) => k !== 'hash').map(([k, v]) => `${k}=${v}`).sort().join('\n');

export function checkInitData(raw: string, token: string, now = Date.now()): InitData {
  if (!raw || raw.length > 4096 || token.length < 16) return { ok: false, why: 'missing' };
  const q = new URLSearchParams(raw), hash = q.get('hash') ?? '';
  if (!/^[0-9a-f]{64}$/.test(hash) || new Set(q.keys()).size !== [...q.keys()].length) return { ok: false, why: 'forged' };
  if (!timingSafeEqual(createHmac('sha256', secret(token)).update(checkString(q)).digest(), Buffer.from(hash, 'hex'))) return { ok: false, why: 'forged' };
  const at = Number(q.get('auth_date')), age = now / 1000 - at;
  if (!Number.isInteger(at) || age > MAX_AGE || age < -60) return { ok: false, why: 'old' };
  let u: { id?: unknown; username?: unknown; first_name?: unknown; is_bot?: unknown };
  try { u = JSON.parse(q.get('user') ?? '') as typeof u; } catch { return { ok: false, why: 'forged' }; }
  if (typeof u.id !== 'number' || !Number.isSafeInteger(u.id) || u.id <= 0 || u.is_bot === true) return { ok: false, why: 'forged' };
  return { ok: true, auth_at: at, hash, user: { id: u.id, username: typeof u.username === 'string' ? u.username.slice(0, 64) : null, first_name: typeof u.first_name === 'string' ? u.first_name.slice(0, 120) : null } };
}
/** What Telegram would write, for tests and the fake Telegram. */
export function signInitData(fields: Record<string, string>, token: string): string {
  const q = new URLSearchParams(fields);
  q.set('hash', createHmac('sha256', secret(token)).update(checkString(q)).digest('hex'));
  return q.toString();
}
/** The key for launch data: the bot's token; with the fake Telegram one made from the webhook secret, so a local run and the tests can sign. */
export function webAppKey(e: NodeJS.ProcessEnv = process.env): string {
  if (e.PB_FAKE_INTEGRATIONS === '1') return e.TELEGRAM_WEBHOOK_SECRET ? `fake:${createHash('sha256').update(e.TELEGRAM_WEBHOOK_SECRET).digest('hex')}` : '';
  return e.TELEGRAM_BOT_TOKEN ?? '';
}
