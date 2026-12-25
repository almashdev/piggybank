import { call, dbMessage } from '@/lib/db/repo';
import { sha256hex } from '@/lib/crypto/enc';
import { readJson } from '@/lib/server/body';
import { getSession } from '@/lib/server/session';
import { allowedEndpoint } from '@/integrations/push';
import { getHolder } from '@/server/account';

// A browser turns push notices on or off for the signed-in person: a cardholder on their account pages, or a team
// member in the portal (`as: "staff"`). The endpoint must be one of the real push services.
export const dynamic = 'force-dynamic';
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
export async function POST(req: Request) {
  const b = ((await readJson(req)) ?? {}) as { endpoint?: unknown; p256dh?: unknown; auth?: unknown; off?: unknown; as?: unknown };
  const endpoint = typeof b.endpoint === 'string' ? b.endpoint : '';
  if (!allowedEndpoint(endpoint)) return json({ error: 'That browser cannot get push notices from this site.' }, 422);
  const hash = sha256hex(endpoint), p256dh = typeof b.p256dh === 'string' ? b.p256dh : '', auth = typeof b.auth === 'string' ? b.auth : '';
  try {
    if (b.as === 'staff') {
      const s = await getSession();
      if (!s || s.aal !== 'aal2') return json({ error: 'Sign in first.' }, 401);
      await call('door', { p_sid: s.sid, p_call: 'staff_do', p_name: 'push_subscribe', p: b.off ? { off: true, hash } : { endpoint, hash, p256dh, auth } });
    } else {
      const h = await getHolder();
      if (!h) return json({ error: 'Sign in first.' }, 401);
      if (b.off) await call('ch_push_unsubscribe', { p_sid: h.sid, p_hash: hash });
      else await call('ch_push_subscribe', { p_sid: h.sid, p_endpoint: endpoint, p_hash: hash, p_p256dh: p256dh, p_auth: auth });
    }
  } catch (e) { return json({ error: dbMessage(e) }, 422); }
  return json({ ok: true });
}
