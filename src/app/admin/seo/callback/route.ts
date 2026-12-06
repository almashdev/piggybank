import { timingSafeEqual } from 'node:crypto';
import { gscExchange } from '@almash/kit/src/seo/gsc-google.ts';
import { gscConfig } from '@/integrations/search';
import { call } from '@/lib/db/repo';
import { getSession, isAdmin } from '@/lib/server/session';

export const dynamic = 'force-dynamic';
const STATE = 'pb_gsc_state';
const back = (why: string) => new Response(null, { status: 303, headers: { location: `/admin/seo?gsc=${why}`, 'cache-control': 'no-store', 'set-cookie': `${STATE}=; Path=/admin/seo; Max-Age=0; HttpOnly; Secure; SameSite=Lax` } });
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

// Google sends the Admin back here with a one-time code. The refresh token goes straight to the database vault
// (app.gsc_connect checks the person is an Admin); it is never logged and never reaches the browser.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const cookie = (name: string) => (req.headers.get('cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);
  const me = await getSession();
  const state = cookie(STATE), code = url.searchParams.get('code');
  if (!me || me.aal !== 'aal2' || !isAdmin(me) || !state || !code || !same(state, url.searchParams.get('state') ?? '')) return back('failed');
  try {
    const got = await gscExchange(gscConfig(), code);
    if (!got.scopeOk) return back('scope');
    if (!got.refreshToken) return back('failed');
    await call('gsc_connect', { p_token: got.refreshToken, p_email: got.email ?? '', p_staff: me.staff_id });
    return back('ok');
  } catch (e) {
    return back((e as { code?: string }).code === '55000' ? 'vault' : 'failed');
  }
}
