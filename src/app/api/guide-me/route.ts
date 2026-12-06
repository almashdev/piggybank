import { guideMeBody } from '@almash/kit/src/guide-me/server.ts';
import { call } from '@/lib/db/repo';
import { getSession } from '@/lib/server/session';
import { getHolder } from '@/server/account';

// Guide me (0039; kit guide-me, as the Almash site has it) for the signed-in person: staff (with the second step done), or
// a cardholder with ?as=holder (never while staff view as them). GET the preference and the run to resume; POST pref,
// start, step and end (kit guide-me/server.ts says the shapes). The person is the signed-in one; 401 keeps nothing.
export const dynamic = 'force-dynamic';
const H = { 'cache-control': 'no-store' };
async function who(req: Request): Promise<{ kind: string; id: string } | null> {
  if (new URL(req.url).searchParams.get('as') === 'holder') { const h = await getHolder(); return h && !h.view_as ? { kind: 'holder', id: h.id } : null; }
  const s = await getSession(); return s && s.aal === 'aal2' ? { kind: 'staff', id: s.staff_id } : null;
}
export async function GET(req: Request) {
  const p = await who(req);
  if (!p) return Response.json({ error: 'Sign in again.' }, { status: 401, headers: H });
  return Response.json((await call('guide_me_state', { p_kind: p.kind, p_id: p.id }).catch(() => null)) ?? { on: false, run: null }, { headers: H });
}
export async function POST(req: Request) {
  const p = await who(req);
  if (!p) return Response.json({ error: 'Sign in again.' }, { status: 401, headers: H });
  const b = guideMeBody(await req.json().catch(() => null));
  if (!b) return Response.json({ error: 'Unknown operation' }, { status: 400, headers: H });
  const r = await call('guide_me_do', { p_kind: p.kind, p_id: p.id, p: b }).catch(() => null);
  return r ? Response.json(r, { headers: H }) : Response.json({ ok: false }, { status: 400, headers: H });
}
