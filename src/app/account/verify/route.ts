import { NextResponse } from 'next/server';
import { call } from '@/lib/db/repo';
import { sha256hex } from '@/lib/crypto/enc';
import { setHolderCookie } from '@/server/account';
import { refAttach } from '@/server/referral';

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
  // the address is proven now: a new account is tied to the partner whose link this browser came through (never at
  // the request for a link, which anyone can make for any address)
  const h = await call<{ email?: string } | null>('ch_session', { p_sid: sid }).catch(() => null);
  if (h?.email) await refAttach('account', h.email);
  return to('/account');
}
