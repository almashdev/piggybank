import 'server-only';
import { visitSeen } from '@almash/kit/live-map/beacon';
import { createLiveMapRoute, type LiveMapRpc } from '@almash/kit/live-map/server';
import { call } from '@/lib/db/repo';
import { env } from '@/lib/server/env';
import { getSession } from '@/lib/server/session';

// The Live map (REQ-112, kit live-map): the team's route and the visits that feed it. Visitors is a page
// of every role, so everyone on the team may open it. The read goes through the door with the asker's own session, so the database checks them again.
const rpc: LiveMapRpc = async <T,>(fn: string, a: Record<string, unknown>) => {
  if (fn !== 'live_map') return call<T>(fn, a);
  const s = await getSession();
  if (!s) throw Object.assign(new Error('Sign in again.'), { code: '42501' });
  return call<T>('door', { p_sid: s.sid, p_call: 'staff_read', p_name: 'live_map', p: (a.p as { part?: string }).part === 'now' ? { part: 'now' } : {} });
};
export const viewer = async () => { const s = await getSession(); return s && { id: s.staff_id, role: s.role, aal: s.aal }; };
export const liveMap = createLiveMapRoute({ rpc, staff: viewer, roles: ['super_admin', 'support', 'growth'] });

/** Pages behind a private link or a partner's sign-in: never on the map. */
const SKIP = /^\/(partners|unsubscribe|widget|fake-issuer|investor|r|go)(\/|$)/i;
/** One sign of life of a public page. The visit has no id of its own: the visitor key is enough, so the browser keeps nothing
 *  for the map. Someone signed in to the team portal is not a visitor. */
export async function visitFrom(headers: Headers, v: { event: 'page' | 'beat' | 'end'; path: unknown; visitor: string; referrer?: unknown; utm?: Record<string, string> }): Promise<void> {
  await visitSeen(rpc, { headers, event: v.event, path: v.path, visitor: v.visitor, session: v.visitor, referrer: v.referrer, utm: { source: v.utm?.utm_source, medium: v.utm?.utm_medium },
    staff: (headers.get('cookie') ?? '').includes(`${env.cookieName()}=`) }, { skip: SKIP, host: new URL(env.origin()).hostname });
}
