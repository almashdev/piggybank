import { call } from '@/lib/db/repo';
import { getSession } from '@/lib/server/session';

export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  const s = await getSession();
  if (!s || s.aal !== 'aal2') return new Response(null, { status: 401 });
  const topics = (new URL(req.url).searchParams.get('topics') ?? '').split(',').filter((t) => /^[a-z_]{2,20}$/.test(t)).slice(0, 10);
  try { return Response.json(await call('door', { p_sid: s.sid, p_call: 'staff_read', p_name: 'live', p: { topics } }), { headers: { 'cache-control': 'no-store' } }); }
  catch { return new Response(null, { status: 401 }); }
}
