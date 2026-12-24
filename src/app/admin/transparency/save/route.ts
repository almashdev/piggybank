import { createHash } from 'node:crypto';
import { checkUpload, storageKey } from '@almash/kit/src/security/upload.ts';
import { dbMessage } from '@/lib/db/repo';
import { getSession, isAdmin, write } from '@/lib/server/session';
import { fileStore } from '@/server/files';

// A month of the balance statement with its PDF. The type is read from the bytes and the key is built here. The file is
// stored first; if the database refuses the month, the stored bytes are deleted again.
export const dynamic = 'force-dynamic';
const MAX = 10 * 1048576;
const say = (body: { ok?: string; error?: string }, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return say({ error: 'Sign in first.' }, 401);
  if (!isAdmin(s)) return say({ error: 'This is for administrators.' }, 403);
  if (Number(req.headers.get('content-length') ?? 0) > MAX + 1048576) return say({ error: 'The document is larger than 10 MB.' }, 413);
  let fd: FormData;
  try { fd = await req.formData(); } catch { return say({ error: 'The upload did not finish. Try again.' }, 400); }
  const p: Record<string, unknown> = Object.fromEntries(['month', 'balances_usd', 'points_usd', 'held_usd', 'attested_by', 'note'].map((k) => [k, String(fd.get(k) ?? '').trim()]));
  if (!['balances_usd', 'points_usd', 'held_usd'].every((k) => /^\d{1,12}(\.\d{1,2})?$/.test(String(p[k])))) return say({ error: 'Enter the three amounts in dollars, for example 1250.00.' }, 400);
  const file = fd.get('file'), store = fileStore();
  let key: string | null = null;
  if (file instanceof File && file.size > 0) {
    const bytes = new Uint8Array(await file.arrayBuffer()), c = checkUpload(bytes, { kind: 'pdf', maxBytes: MAX });
    if (!c.ok) return say({ error: c.message }, 400);
    key = storageKey('attestations', c.ext);
    await store.put(key, bytes, c.contentType);
    p.file = { key, name: file.name.slice(0, 120), sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length };
  }
  try {
    const r = await write<{ old_file: string | null }>('admin', 'attestation_save', p);
    if (r.old_file) await store.delete(r.old_file).catch(() => undefined);
  } catch (e) {
    if (key) await store.delete(key).catch(() => undefined);
    return say({ error: dbMessage(e) }, 400);
  }
  return say({ ok: 'Published. It is on the transparency page now.' });
}
