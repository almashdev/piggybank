import { call } from '@/lib/db/repo';
import { unsubOk } from '@/server/public';

// One-click unsubscribe (RFC 8058): mail apps POST here with the address and its token from the List-Unsubscribe header.
export async function POST(req: Request) {
  const u = new URL(req.url);
  const e = u.searchParams.get('e') ?? '', t = u.searchParams.get('t') ?? '';
  if (!e || !unsubOk(e, t)) return new Response('refused', { status: 400 });
  await call('email_suppress', { p_address: e, p_reason: 'unsubscribe' });
  return new Response('unsubscribed', { status: 200 });
}
