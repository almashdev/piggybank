import 'server-only';
import { createHash } from 'node:crypto';
import { checkUpload, storageKey } from '@almash/kit/src/security/upload.ts';
import { hDo, type Holder } from './account';
import { fileStore } from './files';
import { photoMaxMb } from './support-photo';
import { failed, no, type Saved } from './uploads';

/** One dispute evidence file: the size is capped (setting card_evidence_max_mb), the type is read from the bytes (JPEG, PNG or
 *  PDF), the key is built here, and the database decides (owner, open dispute, file count). If it refuses, the bytes are deleted. */
export async function saveEvidence(h: Holder, id: string, bytes: Uint8Array, label: string): Promise<Saved> {
  const c = checkUpload(bytes, { kind: 'image_or_pdf', maxBytes: (await photoMaxMb()) * 1048576 });
  if (!c.ok) return no(c.message);
  const key = storageKey('disputes', c.ext), store = fileStore();
  await store.put(key, bytes, c.contentType);
  try {
    await hDo(h, 'dispute_evidence_add', { id, key, type: c.contentType, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), label: label.trim().slice(0, 80) || 'Evidence' });
  } catch (e) { await store.delete(key).catch(() => undefined); return failed(e); }
  return { ok: 'File added to the dispute.' };
}
