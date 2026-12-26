import 'server-only';
import { createHash } from 'node:crypto';
import { checkUpload, RULES, storageKey } from '@almash/kit/src/security/upload.ts';
import { fileStore } from './files';
import { failed, no, type Saved } from './uploads';

// A receipt or a bill, from the website or the app: added with its picture or PDF, and opened again by an Admin. The type is read
// from the bytes, the key is built here, and the bytes are deleted when the database refuses the entry.
type Door = <T>(kind: 'read' | 'do', name: string, p: Record<string, unknown>) => Promise<T>;
export const BILL_MAX = RULES.document.maxBytes;
const TEXT = ['supplier', 'bill_no', 'bill_on', 'currency', 'total', 'tax', 'account', 'note', 'paid_from', 'paid_on'] as const;

export async function saveBill(door: Door, field: (key: (typeof TEXT)[number]) => string, taxClaim: boolean, bytes: Uint8Array): Promise<Saved> {
  if (!bytes.length) return no('Choose the receipt or the bill.');
  const c = checkUpload(bytes, RULES.document);
  if (!c.ok) return no(c.message);
  const key = storageKey('bills', c.ext), store = fileStore();
  await store.put(key, bytes, c.contentType);
  try {
    await door('do', 'bill_save', { ...Object.fromEntries(TEXT.map((k) => [k, field(k)])), tax_claim: taxClaim, file_key: key, file_type: c.contentType, file_sha256: createHash('sha256').update(bytes).digest('hex') });
  } catch (e) { await store.delete(key).catch(() => undefined); return failed(e); }
  return { ok: 'Saved. It goes into the books once it is approved.' };
}
/** The file of one bill with its name, or null when there is none. */
export async function billFile(door: Door, id: string): Promise<{ body: Uint8Array; contentType: string; name: string } | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const r = await door<{ key: string; name: string } | null>('read', 'bill_file', { id }).catch(() => null), f = r ? await fileStore().get(r.key) : null;
  return f && r ? { ...f, name: `${r.name}.${r.key.split('.').pop()}` } : null;
}
