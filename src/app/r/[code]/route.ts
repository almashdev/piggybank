import { NextResponse } from 'next/server';
import { call } from '@/lib/db/repo';
import { isBot } from '@almash/kit/src/track/shared.ts';
import { ipHash } from '@/lib/server/session';
import { cookies } from 'next/headers';
import { dailyKey, visitorId } from '@/server/public';
import { CHANNEL_COOKIE, REF_COOKIE } from '@/server/referral';

// A referral partner's link: /r/<code>. The click is counted, the code is remembered in a first-party cookie for the
// set number of days, and the visitor lands on the home page. A channel's link (/r/ref_x) counts the click for that channel and
// lands on the page the growth desk set for it; its cookie is left out when the visitor declined the visit counter. The visitor of a partner lands on the home page. An unknown or paused code just lands on the home page.
export const dynamic = 'force-dynamic';
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  const res = NextResponse.redirect(`${host?.startsWith('127.') || host?.startsWith('localhost') ? 'http' : 'https'}://${host}/`, { status: 302, headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' } });
  if (/^ref_[a-z0-9]{1,16}$/i.test(code) && !isBot(req.headers.get('user-agent'))) {
    try {
      const declined = (await cookies()).get('pb_c')?.value === 'no', ch = code.toLowerCase();
      const r = await call<{ ok: boolean; landing?: string; days?: number }>('channel_click', { p_code: ch, p_ip_key: await ipHash(), p_vid: (declined ? null : await visitorId()) ?? (await dailyKey()) });
      if (r.ok) {
        res.headers.set('location', new URL(r.landing ?? '/', res.headers.get('location')!).href);
        if (!declined) res.cookies.set(CHANNEL_COOKIE, ch, { httpOnly: true, sameSite: 'lax', path: '/', secure: process.env.PB_DEV_INSECURE_COOKIE !== '1', maxAge: (r.days ?? 30) * 86400 });
      }
    } catch { /* the visitor still lands on the site */ }
    return res;
  }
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
