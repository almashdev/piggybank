import { createHash } from 'node:crypto';
import { checkUpload, storageKey } from '@almash/kit/src/security/upload.ts';
import { call, dbMessage } from '@/lib/db/repo';
import { getHolder, hDo } from '@/server/account';
import { fileStore } from '@/server/files';

// A dispute evidence file from the cardholder: the size is capped (setting card_evidence_max_mb), the type is read from
// the bytes (JPEG, PNG or PDF), the key is built here, and the database row (owner, open dispute, file count) decides.
// If the database refuses, the stored bytes are deleted again.
export const dynamic = 'force-dynamic';
const H = { 'cache-control': 'no-store' };
export async function POST(req: Request) {
  const h = await getHolder();
  if (!h) return Response.json({ error: 'Sign in first.' }, { status: 401, headers: H });
  if (h.view_as) return Response.json({ error: 'This is a read-only view. Nothing was changed.' }, { status: 403, headers: H });
  const maxMb = await call<{ card_evidence_max_mb?: number }>('public_settings').then((s) => Number(s.card_evidence_max_mb) || 10).catch(() => 10);
  const len = Number(req.headers.get('content-length') ?? 0);
  if (len > (maxMb + 1) * 1048576) return Response.json({ error: `The file is larger than ${maxMb} MB.` }, { status: 413, headers: H });
  let fd: FormData;
  try { fd = await req.formData(); } catch { return Response.json({ error: 'Choose a file to upload.' }, { status: 400, headers: H }); }
  const file = fd.get('file'), id = String(fd.get('id') ?? ''), label = String(fd.get('label') ?? '').slice(0, 80);
  if (!(file instanceof File) || !/^[0-9a-f-]{36}$/.test(id)) return Response.json({ error: 'Choose a file to upload.' }, { status: 400, headers: H });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const c = checkUpload(bytes, { kind: 'image_or_pdf', maxBytes: maxMb * 1048576 });
  if (!c.ok) return Response.json({ error: c.message }, { status: 400, headers: H });
  const key = storageKey('disputes', c.ext), store = fileStore();
  await store.put(key, bytes, c.contentType);
  try {
    await hDo(h, 'dispute_evidence_add', { id, key, type: c.contentType, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), label: label || file.name.replace(/\.[^.]+$/, '').slice(0, 80) || 'Evidence' });
  } catch (e) {
    await store.delete(key).catch(() => undefined);
    return Response.json({ error: dbMessage(e) }, { status: 400, headers: H });
  }
  return Response.json({ ok: 'File added to the dispute.' }, { headers: H });
}
