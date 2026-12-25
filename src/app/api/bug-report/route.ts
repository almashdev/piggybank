import { getSession } from '@/lib/server/session';
import { readBody } from '@/lib/server/body';
import { bugPicture, bugReportRoute } from '@/server/bug-report';

// Report a bug (0054): POST what a BugReportButton sends (src/server/bug-report.ts). GET ?id=<report>&n=<i>: one picture, for its
// reporter or an Admin. Never cached.
export const dynamic = 'force-dynamic';
const H = { 'cache-control': 'private, no-store' };
const who = async () => { const s = await getSession(); return s && s.aal === 'aal2' ? { id: s.staff_id, sid: s.sid } : null; };
const report = bugReportRoute(who);

export async function POST(req: Request) {
  // nobody signed in: answered before a byte of the pictures is read
  if (!(await who())) return Response.json({ ok: false, message: 'Sign in again.' }, { status: 401, headers: H });
  const body = await readBody(req, 32 * 1048576).catch(() => Buffer.alloc(0));   // at most 6 pictures of 5 MB, and the words
  if (!body) return Response.json({ ok: false, message: 'The pictures are too large together. Send fewer.' }, { status: 413, headers: H });
  return report(new Request(req.url, { method: 'POST', headers: req.headers, body: new Uint8Array(body) }));
}

export async function GET(req: Request) {
  const by = await who();
  if (!by) return new Response('Sign in again.', { status: 401, headers: H });
  const q = new URL(req.url).searchParams, f = await bugPicture(by.sid, q.get('id') ?? '', Number(q.get('n') ?? 0));
  if (!f) return new Response('No such picture.', { status: 404, headers: H });
  return new Response(Buffer.from(f.body), { headers: { 'content-type': f.type, ...H, 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox" } });
}
