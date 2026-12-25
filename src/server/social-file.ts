import 'server-only';
import { createHash } from 'node:crypto';
import { storageKey } from '@almash/kit/src/security/upload.ts';
import { checkMedia } from '@/integrations/social/media';
import { fileStore } from './files';
import { failed, no, type Saved } from './uploads';

export interface MediaRules { image_mb: number; video_mb: number; video_secs: number }
type Door = <T>(kind: 'read' | 'do', name: string, p?: Record<string, unknown>) => Promise<T>;

/** An image or a video for a social post, from the website or the app. The caps are settings (`rules`, read through the door); the
 *  type and the video length are read from the bytes; the key is built here; the database checks the rules again. If it refuses,
 *  the stored bytes are deleted. The file it replaces is deleted once the new one is in. `more` adds it after the first file. */
export async function saveSocialFile(door: Door, rules: MediaRules, id: string, bytes: Uint8Array, more = false): Promise<Saved> {
  const c = checkMedia(bytes, { imageBytes: rules.image_mb * 1048576, videoBytes: rules.video_mb * 1048576, videoSecs: rules.video_secs });
  if (!c.ok) return no(c.message);
  const key = storageKey('social', c.ext), store = fileStore();
  await store.put(key, bytes, c.contentType);
  try {
    const r = await door<{ old_key: string | null }>('do', more ? 'social_media_add' : 'social_media_set', { id, key, type: c.kind, bytes: bytes.length, secs: c.secs, sha256: createHash('sha256').update(bytes).digest('hex') });
    if (r.old_key) await store.delete(r.old_key).catch(() => undefined);
  } catch (e) { await store.delete(key).catch(() => undefined); return failed(e); }
  return { ok: c.kind === 'video' ? 'Video added. It is checked again before it can be approved.' : 'Image added. It is checked again before it can be approved.' };
}
