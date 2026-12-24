import 'server-only';
import { createHash } from 'node:crypto';
import { checkUpload, storageKey } from '@almash/kit/src/security/upload.ts';
import { call, dbMessage } from '@/lib/db/repo';
import { hDo, type Holder } from './account';
import { fileStore } from './files';

// A photo or a PDF in the support thread: the size is capped (setting card_evidence_max_mb), the type is read from the
// bytes, the key is built here, and the database decides (owner, photos a day). If it refuses, the bytes are deleted again.
export const photoMaxMb = () => call<{ card_evidence_max_mb?: number }>('public_settings').then((s) => Number(s.card_evidence_max_mb) || 10).catch(() => 10);

export async function saveSupportPhoto(h: Holder, bytes: Uint8Array, body: string): Promise<{ ok: string } | { error: string }> {
  const c = checkUpload(bytes, { kind: 'image_or_pdf', maxBytes: (await photoMaxMb()) * 1048576 });
  if (!c.ok) return { error: c.message };
  const key = storageKey('support', c.ext), store = fileStore();
  await store.put(key, bytes, c.contentType);
  try {
    await hDo(h, 'support_photo', { key, type: c.contentType, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), body: body.slice(0, 4000) });
  } catch (e) {
    await store.delete(key).catch(() => undefined);
    return { error: dbMessage(e) };
  }
  return { ok: 'Sent with your photo. A person replies here.' };
}
/** The cardholder's own photo (the database checks the owner by the session). */
export async function supportPhoto(h: Holder, id: string) {
  const r = await call<{ key: string } | null>('ch_support_photo', { p_sid: h.sid, p_id: id }).catch(() => null);
  return r ? fileStore().get(r.key) : null;
}
