import { createHash, timingSafeEqual } from 'node:crypto';
import { call } from '@/lib/db/repo';
import { ipHash } from '@/lib/server/session';

// The Almash hub's read-only business card for PiggyBank: numbers only, no personal data. The hub sends its key as a bearer
// token; this route compares its SHA-256 to HUB_READ_KEY_SHA256 (set on the server) in constant time and fails closed when
// the variable is missing. Rate limited per caller. Never cached.
export const dynamic = 'force-dynamic';
const H = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' };

export async function GET(req: Request) {
  const want = process.env.HUB_READ_KEY_SHA256 ?? '';
  if (!/^[0-9a-f]{64}$/.test(want)) return Response.json({ error: 'not configured' }, { status: 503, headers: H });
  const ok = await call<boolean>('rate_check', { p_key: `hub:${await ipHash()}`, p_limit: 60, p_window: '1 minute' }).catch(() => false);
  if (!ok) return Response.json({ error: 'slow down' }, { status: 429, headers: H });
  const m = /^Bearer ([\x21-\x7e]{16,200})$/.exec(req.headers.get('authorization') ?? '');
  const got = createHash('sha256').update(m?.[1] ?? '').digest();
  if (!m || !timingSafeEqual(got, Buffer.from(want, 'hex'))) return Response.json({ error: 'unauthorized' }, { status: 401, headers: H });
  return Response.json(await call('hub_summary'), { headers: H });
}
