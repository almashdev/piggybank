import { createHash } from 'node:crypto';
import { storageKey } from '@almash/kit/src/security/upload.ts';
import { dbMessage } from '@/lib/db/repo';
import { getSession, read, write } from '@/lib/server/session';
import { checkMedia } from '@/integrations/social/media';
import { fileStore } from '@/server/files';

// An image or a video for a social post. The caps are settings (read through the door); the type and the video length are read
// from the bytes; the key is built here; the database checks the rules again and refuses a file that does not fit the post.
// If it refuses, the stored bytes are deleted. The file it replaces is deleted once the new one is in.
// With `more` the file is added after the first one (a carousel); DELETE ?media= takes one of those off again.
export const dynamic = 'force-dynamic';
const H = { 'cache-control': 'no-store' };
const err = (error: string, status: number) => Response.json({ error }, { status, headers: H });
export async function POST(req: Request) {
  const s = await getSession();
  if (!s || s.aal !== 'aal2') return err('Sign in first.', 401);
  let rules: { image_mb: number; video_mb: number; video_secs: number };
  try { rules = await read('staff', 'social_media_rules'); } catch (e) { return err(dbMessage(e), 403); }
  const lim = { imageBytes: rules.image_mb * 1048576, videoBytes: rules.video_mb * 1048576, videoSecs: rules.video_secs };
  if (Number(req.headers.get('content-length') ?? 0) > Math.max(lim.imageBytes, lim.videoBytes) + 1048576) return err(`The file is larger than ${rules.video_mb} MB.`, 413);
  let fd: FormData;
  try { fd = await req.formData(); } catch { return err('Choose a file to upload.', 400); }
  const file = fd.get('file'), id = String(fd.get('id') ?? ''), more = fd.get('more') === '1';
  if (!(file instanceof File) || !/^[0-9a-f-]{36}$/.test(id)) return err('Choose a file to upload.', 400);
  const bytes = new Uint8Array(await file.arrayBuffer()), c = checkMedia(bytes, lim);
  if (!c.ok) return err(c.message, 400);
  const key = storageKey('social', c.ext), store = fileStore();
  await store.put(key, bytes, c.contentType);
  try {
    const r = await write<{ old_key: string | null }>('staff', more ? 'social_media_add' : 'social_media_set', { id, key, type: c.kind, bytes: bytes.length, secs: c.secs, sha256: createHash('sha256').update(bytes).digest('hex') });
    if (r.old_key) await store.delete(r.old_key).catch(() => undefined);
  } catch (e) {
    await store.delete(key).catch(() => undefined);
    return err(dbMessage(e), 400);
  }
  return Response.json({ ok: c.kind === 'video' ? 'Video added. It is checked again before it can be approved.' : 'Image added. It is checked again before it can be approved.' }, { headers: H });
}

/** Take the file off a post (it goes back to waiting for one). */
export async function DELETE(req: Request) {
  const s = await getSession();
  if (!s || s.aal !== 'aal2') return err('Sign in first.', 401);
  const q = new URL(req.url).searchParams, media = q.get('media'), id = media ?? q.get('id') ?? '';
  if (!/^[0-9a-f-]{36}$/.test(id)) return err('That post was not found.', 400);
  try {
    const r = await write<{ old_key: string | null }>('staff', media ? 'social_media_drop' : 'social_media_clear', media ? { media } : { id });
    if (r.old_key) await fileStore().delete(r.old_key).catch(() => undefined);
  } catch (e) { return err(dbMessage(e), 400); }
  return Response.json({ ok: 'File removed.' }, { headers: H });
}
