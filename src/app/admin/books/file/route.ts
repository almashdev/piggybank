import { createHash } from 'node:crypto';
import { checkUpload, RULES, storageKey } from '@almash/kit/src/security/upload.ts';
import { revalidatePath } from 'next/cache';
import { dbMessage } from '@/lib/db/repo';
import { getSession, read, write } from '@/lib/server/session';
import { fileResponse, fileStore } from '@/server/files';

// A receipt or a bill: added with its picture or PDF, and opened again by an Admin. The type is read from the bytes, the key is
// built here, and the bytes are deleted when the database refuses the entry.
export const dynamic = 'force-dynamic';
const H = { 'cache-control': 'no-store' }, err = (error: string, status: number) => Response.json({ error }, { status, headers: H });
const admin = async () => { const s = await getSession(); return s && s.aal === 'aal2' && (s.role === 'admin' || s.role === 'super_admin') ? s : null; };
const TEXT = ['supplier', 'bill_no', 'bill_on', 'currency', 'total', 'tax', 'account', 'note', 'paid_from', 'paid_on'] as const;
export async function POST(req: Request) {
  if (!(await admin())) return err('Sign in first.', 401);
  if (Number(req.headers.get('content-length') ?? 0) > RULES.document.maxBytes + 1048576) return err('The file is larger than 15 MB.', 413);
  let fd: FormData;
  try { fd = await req.formData(); } catch { return err('Choose the receipt or the bill.', 400); }
  const file = fd.get('file');
  if (!(file instanceof File) || !file.size) return err('Choose the receipt or the bill.', 400);
  const bytes = new Uint8Array(await file.arrayBuffer()), c = checkUpload(bytes, RULES.document);
  if (!c.ok) return err(c.message, 400);
  const key = storageKey('bills', c.ext), store = fileStore();
  await store.put(key, bytes, c.contentType);
  try {
    await write('admin', 'bill_save', { ...Object.fromEntries(TEXT.map((k) => [k, String(fd.get(k) ?? '')])), tax_claim: fd.get('tax_claim') === 'on', file_key: key, file_type: c.contentType, file_sha256: createHash('sha256').update(bytes).digest('hex') });
  } catch (e) { await store.delete(key).catch(() => undefined); return err(dbMessage(e), 400); }
  revalidatePath('/admin/books');
  return Response.json({ ok: 'Saved. It goes into the books once it is approved.' }, { headers: H });
}
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get('id') ?? '', gone = () => new Response('Not found.', { status: 404, headers: H });
  if (!(await admin()) || !/^[0-9a-f-]{36}$/.test(id)) return gone();
  const r = await read<{ key: string; name: string } | null>('admin', 'bill_file', { id }).catch(() => null), f = r ? await fileStore().get(r.key) : null;
  return f && r ? fileResponse(f, `${r.name}.${r.key.split('.').pop()}`) : gone();
}
