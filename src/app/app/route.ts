import { NextResponse } from 'next/server';
import { getSession } from '@/lib/server/session';
import { getHolder } from '@/server/account';

// /app: where the store app opens. A signed-in cardholder goes to their account, a team member to the team portal,
// anyone else to the home page. The same address works in a browser.
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? 'piggybank.cards';
  const to = (p: string) => NextResponse.redirect(`${host.startsWith('127.') || host.startsWith('localhost') ? 'http' : 'https'}://${host}${p}`, { status: 302, headers: { 'cache-control': 'no-store' } });
  if (await getHolder()) return to('/account');
  const s = await getSession();
  if (s) return to(s.aal === 'aal2' ? '/staff' : '/sign-in/second-factor');
  return to('/');
}
