import { NextResponse } from 'next/server';
import { call } from '@/lib/db/repo';
import { isBot } from '@almash/kit/src/track/shared.ts';
import { ipHash } from '@/lib/server/session';
import { visitorId } from '@/server/public';
import { REF_COOKIE } from '@/server/referral';

// A referral partner's link: /r/<code>. The click is counted, the code is remembered in a first-party cookie for the
// set number of days, and the visitor lands on the home page. An unknown or paused code just lands on the home page.
export const dynamic = 'force-dynamic';
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  const res = NextResponse.redirect(`${host?.startsWith('127.') || host?.startsWith('localhost') ? 'http' : 'https'}://${host}/`, { status: 302, headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' } });
  if (!/^[a-z0-9]{4,20}$/i.test(code) || isBot(req.headers.get('user-agent'))) return res;
  try {
    const r = await call<{ ok: boolean; days?: number }>('ref_click', { p_code: code.toLowerCase(), p_ip_key: await ipHash() });
    if (r.ok) {
      res.cookies.set(REF_COOKIE, code.toLowerCase(), { httpOnly: true, sameSite: 'lax', path: '/', secure: process.env.PB_DEV_INSECURE_COOKIE !== '1', maxAge: (r.days ?? 30) * 86400 });
      const vid = await visitorId();
      if (vid) await call('ref_attach', { p_code: code.toLowerCase(), p_kind: 'visitor', p_ref: vid });
    }
  } catch { /* the visitor still lands on the site */ }
  return res;
}
