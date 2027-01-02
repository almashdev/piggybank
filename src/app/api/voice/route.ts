import { readBody } from '@/lib/server/body';
import { getSession } from '@/lib/server/session';
import { getHolder } from '@/server/account';
import { VOICE_BODY, webVoice } from '@/server/mobile-voice';

// "Speak instead of typing" on the website (components/speak.tsx): a recording becomes words and is not kept. The same service and the same
// daily count as the app's /voice. ?as=staff: a box of the team portal; a person may be signed in to both.
export const dynamic = 'force-dynamic';
const H = { 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' };
const no = (message: string, status: number) => Response.json({ ok: false, message }, { status, headers: H });
export async function POST(req: Request) {
  const team = new URL(req.url).searchParams.get('as') === 'staff', s = team ? await getSession() : null, h = team ? null : await getHolder();
  if (h?.view_as) return no('This is a read-only view.', 403);
  const who = team ? (s?.aal === 'aal2' ? s.staff_id : null) : h?.terms_ok ? h.id : null;
  if (!who) return no('Sign in again to continue.', 401);   // before a byte of the recording is read
  const body = await readBody(req, VOICE_BODY).catch(() => Buffer.alloc(0));
  if (!body) return no('The recording must be under 10 MB.', 413);
  const r = await webVoice(new Request(req.url, { method: 'POST', headers: { 'content-type': req.headers.get('content-type') ?? '' }, body: new Uint8Array(body) }), who, team);
  return Response.json(r.body, { status: r.status, headers: H });
}
