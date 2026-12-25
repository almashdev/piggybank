import { guideMeBody } from '@almash/kit/src/guide-me/server.ts';
import { call } from '@/lib/db/repo';
import { readJson } from '@/lib/server/body';
import { getSession } from '@/lib/server/session';
import { getHolder } from '@/server/account';

// Guide me (0039; kit guide-me) for the signed-in person: staff (with the second step done), or
// a cardholder with ?as=holder (never while staff view as them). GET the preference and the run to resume; POST pref,
// start, step and end (kit guide-me/server.ts says the shapes). The person is the signed-in one; 401 keeps nothing.
export const dynamic = 'force-dynamic';
const H = { 'cache-control': 'no-store' };
/** The state (no p) or a step of the signed-in person's own guide: the database reads who it is from the session. */
type Ask = (p?: Record<string, unknown>) => Promise<unknown>;
async function who(req: Request): Promise<Ask | null> {
  if (new URL(req.url).searchParams.get('as') === 'holder') { const h = await getHolder(); return h && !h.view_as ? (p) => call('ch_guide', { p_sid: h.sid, p: p ?? null }) : null; }
  const s = await getSession(); return s && s.aal === 'aal2' ? (p) => call('staff_call', { p_sid: s.sid, p_fn: p ? 'guide_me_do' : 'guide_me_state', p: p ?? {} }) : null;
}
export async function GET(req: Request) {
  const p = await who(req);
  if (!p) return Response.json({ error: 'Sign in again.' }, { status: 401, headers: H });
  return Response.json((await p().catch(() => null)) ?? { on: false, run: null }, { headers: H });
}
export async function POST(req: Request) {
  const p = await who(req);
  if (!p) return Response.json({ error: 'Sign in again.' }, { status: 401, headers: H });
  const b = guideMeBody(await readJson(req));
  if (!b) return Response.json({ error: 'Unknown operation' }, { status: 400, headers: H });
  const r = await p({ ...b }).catch(() => null);
  return r ? Response.json(r, { headers: H }) : Response.json({ ok: false }, { status: 400, headers: H });
}
