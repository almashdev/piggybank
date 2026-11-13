import { NextResponse } from 'next/server';
import { call } from '@/lib/db/repo';
import { sha256hex } from '@/lib/crypto/enc';
import { setHolderCookie } from '@/server/account';

// The link from the sign-in email. Used once; a used, expired or unknown link goes back to the sign-in page.
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  const t = new URL(req.url).searchParams.get('t') ?? '';
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  const to = (p: string) => NextResponse.redirect(`${host?.startsWith('127.') || host?.startsWith('localhost') ? 'http' : 'https'}://${host}${p}`, { status: 303, headers: { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(t)) return to('/account/sign-in?link=bad');
  const sid = await call<string | null>('ch_login_finish', { p_token_hash: sha256hex(t) });
  if (!sid) return to('/account/sign-in?link=bad');
  await setHolderCookie(sid);
  return to('/account');
}
