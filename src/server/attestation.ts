import 'server-only';
import { createHash } from 'node:crypto';
import { checkUpload, storageKey } from '@almash/kit/src/security/upload.ts';
import { fileStore } from './files';
import { failed, no, type Saved } from './uploads';

// A month of the balance statement with its PDF, from the website or the app. The type is read from the bytes and the key is
// built here. The file is stored first; if the database refuses the month, the stored bytes are deleted again.
export const STATEMENT_MAX = 10 * 1048576;
const TEXT = ['month', 'balances_usd', 'points_usd', 'held_usd', 'attested_by', 'note'] as const;
export async function publishMonth(write: <T>(name: 'attestation_save', p: Record<string, unknown>) => Promise<T>, field: (key: (typeof TEXT)[number]) => string, bytes: Uint8Array, name: string): Promise<Saved> {
  const p: Record<string, unknown> = Object.fromEntries(TEXT.map((k) => [k, field(k).trim()])), store = fileStore();
  if (!['balances_usd', 'points_usd', 'held_usd'].every((k) => /^\d{1,12}(\.\d{1,2})?$/.test(String(p[k])))) return no('Enter the three amounts in dollars, for example 1250.00.');
  let key: string | null = null;
  if (bytes.length) {
    const c = checkUpload(bytes, { kind: 'pdf', maxBytes: STATEMENT_MAX });
    if (!c.ok) return no(c.message);
    key = storageKey('attestations', c.ext);
    await store.put(key, bytes, c.contentType);
    p.file = { key, name: name.slice(0, 120) || 'statement.pdf', sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length };
  }
  try {
    const r = await write<{ old_file: string | null }>('attestation_save', p);
    if (r.old_file) await store.delete(r.old_file).catch(() => undefined);
  } catch (e) { if (key) await store.delete(key).catch(() => undefined); return failed(e); }
  return { ok: 'Published. It is on the transparency page now.' };
}
