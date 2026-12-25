import { readBugReport, bugShotKey } from '@almash/kit/src/bug-report/server.ts';
import { call } from '@/lib/db/repo';
import { getSession } from '@/lib/server/session';
import { SCHEMA_MARKER } from '@/lib/schema-marker';
import { readForm } from '@/lib/server/body';
import { fileStore } from '@/server/files';

// Report a bug (0054; kit bug-report): POST the form a BugReportButton sends (checked and cleaned
// again here), the pictures kept in the private file store under bug-reports/<id>/ (key made here). GET ?id=<report>&n=<i>:
// one picture, for its reporter or an Admin (the database decides who may read the report). Never cached.
export const dynamic = 'force-dynamic';
const H = { 'cache-control': 'private, no-store' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const words = (e: unknown, d: string) => (e instanceof Error ? e.message.replace(/^.*?ERROR:\s*/, '') : d);
type Shot = { path: string; mime: string; bytes: number; kind: string };

async function who(): Promise<string | null> {
  const s = await getSession();
  return s && s.aal === 'aal2' ? s.sid : null;
}

export async function POST(req: Request) {
  const by = await who();
  if (!by) return Response.json({ ok: false, message: 'Sign in again.' }, { status: 401, headers: H });
  const fd = await readForm(req, 32 * 1048576);   // at most 6 pictures of 5 MB, and the words
  if (fd === 'large') return Response.json({ ok: false, message: 'The pictures are too large together. Send fewer.' }, { status: 413, headers: H });
  const host = req.headers.get('host') ?? 'piggybank.cards';
  const r = await readBugReport(fd, { origin: `https://${host}`, portals: ['staff'], schema: SCHEMA_MARKER, userAgent: req.headers.get('user-agent') });
  if (!r.ok) return Response.json({ ok: false, message: r.message }, { status: r.status, headers: H });
  const shots: Shot[] = [];
  try {
    for (const s of r.shots) {
      const path = bugShotKey(r.report.id, s.ext);
      await fileStore().put(path, s.bytes, s.mime);
      shots.push({ path, mime: s.mime, bytes: s.bytes.length, kind: s.kind });
    }
    const out = await call<{ id: string; number: string }>('staff_call', { p_sid: by, p_fn: 'bug_report_create', p: { ...r.report, portal: 'staff', screenshots: shots } });
    return Response.json({ ok: true, data: out }, { headers: H });
  } catch (e) {
    // refused (the daily limit, a bad field) or a picture failed: the pictures stored for it are removed, not left behind
    await Promise.all(shots.map((x) => fileStore().delete(x.path).catch(() => undefined)));
    return Response.json({ ok: false, message: words(e, 'The report was not sent.') }, { status: 400, headers: H });
  }
}

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const id = q.get('id') ?? '', n = Number(q.get('n') ?? 0);
  if (!UUID.test(id) || !Number.isInteger(n) || n < 0 || n > 5) return new Response('Unknown picture.', { status: 400, headers: H });
  const by = await who();
  if (!by) return new Response('Sign in again.', { status: 401, headers: H });
  const b = await call<{ screenshots?: Shot[] } | null>('staff_call', { p_sid: by, p_fn: 'bug_reports_read', p: { id } }).catch(() => null);
  const shot = b?.screenshots?.[n];
  const got = shot && /^bug-reports\//.test(shot.path) ? await fileStore().get(shot.path) : null;
  if (!shot || !got) return new Response('No such picture.', { status: 404, headers: H });
  return new Response(Buffer.from(got.body), { headers: { 'content-type': ['image/png', 'image/jpeg', 'image/webp'].includes(shot.mime) ? shot.mime : 'application/octet-stream', ...H,
    'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox" } });
}
