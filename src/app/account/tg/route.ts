import { NextResponse } from 'next/server';
import { accountPath } from '@/features/card/links';
import { call } from '@/lib/db/repo';
import { sha256hex } from '@/lib/crypto/enc';
import { getHolder, setHolderCookie } from '@/server/account';

// The one-time link from the bot to a page of the account (10 minutes, once). to= names the page, from a fixed list. A
// browser that is already signed in as the same person goes straight there, so the second button of a message works too;
// a used or old link elsewhere goes to the sign-in page, which then continues to that page.
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, t = q.get('t') ?? '', page = accountPath(q.get('to'));
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  const to = (p: string) => NextResponse.redirect(`${host?.startsWith('127.') || host?.startsWith('localhost') ? 'http' : 'https'}://${host}${p}`, { status: 303, headers: { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
  const again = `/account/sign-in?link=bad${page === '/account' ? '' : `&next=${encodeURIComponent(page)}`}`;
  if (!/^[0-9a-f]{48}$/.test(t)) return to(again);
  const hash = sha256hex(t), h = await getHolder();
  if (h && !h.view_as && await call<string | null>('ch_tg_web_peek', { p_token_hash: hash }).catch(() => null) === h.id) return to(page);
  const r = await call<{ sid: string; next: string } | null>('ch_tg_web_login', { p_token_hash: hash }).catch(() => null);
  if (!r) return to(again);
  await setHolderCookie(r.sid);
  return to(q.has('to') ? page : accountPath(r.next));
}
