import { readForm } from '@/lib/server/body';
import { getSession, isAdmin, write } from '@/lib/server/session';
import { STATEMENT_MAX, publishMonth } from '@/server/attestation';

// A month of the balance statement with its PDF (src/server/attestation.ts, shared with the app).
export const dynamic = 'force-dynamic';
const say = (body: { ok?: string; error?: string }, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return say({ error: 'Sign in first.' }, 401);
  if (!isAdmin(s)) return say({ error: 'This is for administrators.' }, 403);
  const fd = await readForm(req, STATEMENT_MAX + 1048576);
  if (fd === 'large') return say({ error: 'The document is larger than 10 MB.' }, 413);
  if (!fd) return say({ error: 'The upload did not finish. Try again.' }, 400);
  const file = fd.get('file'), sent = file instanceof File && file.size > 0 ? file : null;
  const r = await publishMonth((name, p) => write('admin', name, p), (k) => String(fd.get(k) ?? ''), sent ? new Uint8Array(await sent.arrayBuffer()) : new Uint8Array(), sent?.name ?? '');
  return 'error' in r ? say({ error: r.error }, r.status) : say({ ok: r.ok });
}
