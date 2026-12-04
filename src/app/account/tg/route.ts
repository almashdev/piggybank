import { NextResponse } from 'next/server';
import { call } from '@/lib/db/repo';
import { sha256hex } from '@/lib/crypto/enc';
import { setHolderCookie } from '@/server/account';

// The one-time link from the bot to the website (10 minutes, once). A used or old link goes to the sign-in page.
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  const t = new URL(req.url).searchParams.get('t') ?? '';
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  const to = (p: string) => NextResponse.redirect(`${host?.startsWith('127.') || host?.startsWith('localhost') ? 'http' : 'https'}://${host}${p}`, { status: 303, headers: { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
  if (!/^[0-9a-f]{48}$/.test(t)) return to('/account/sign-in?link=bad');
  const r = await call<{ sid: string; next: string } | null>('ch_tg_web_login', { p_token_hash: sha256hex(t) }).catch(() => null);
  if (!r) return to('/account/sign-in?link=bad');
  await setHolderCookie(r.sid);
  return to(/^\/account[a-z0-9/_?=&-]*$/.test(r.next) ? r.next : '/account');
}
