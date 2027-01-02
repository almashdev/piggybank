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
 *  the stored bytes are deleted. The file it replaces is deleted once the new one is in. `more` adds it after the first file;
 *  files chosen together carry the same `pick` and their `place` in it, and stand in that order whenever each one arrives. */
export async function saveSocialFile(door: Door, rules: MediaRules, id: string, bytes: Uint8Array, more = false, from: { pick?: unknown; place?: unknown } = {}): Promise<Saved> {
  const c = checkMedia(bytes, { imageBytes: rules.image_mb * 1048576, videoBytes: rules.video_mb * 1048576, videoSecs: rules.video_secs });
  if (!c.ok) return no(c.message);
  const pick = typeof from.pick === 'string' && /^[0-9a-f-]{36}$/.test(from.pick) ? { pick: from.pick, place: Math.min(99, Math.max(0, Math.trunc(Number(from.place)) || 0)) } : {};
  const key = storageKey('social', c.ext), store = fileStore();
  await store.put(key, bytes, c.contentType);
  try {
    const r = await door<{ old_key: string | null }>('do', more ? 'social_media_add' : 'social_media_set', { id, key, type: c.kind, bytes: bytes.length, secs: c.secs, sha256: createHash('sha256').update(bytes).digest('hex'), ...(more ? pick : {}) });
    if (r.old_key) await store.delete(r.old_key).catch(() => undefined);
  } catch (e) { await store.delete(key).catch(() => undefined); return failed(e); }
  return { ok: c.kind === 'video' ? 'Video added. It is checked again before it can be approved.' : 'Image added. It is checked again before it can be approved.' };
}
