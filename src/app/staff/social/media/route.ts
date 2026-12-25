import { dbMessage } from '@/lib/db/repo';
import { readForm } from '@/lib/server/body';
import { getSession, read, write } from '@/lib/server/session';
import { fileStore } from '@/server/files';
import { saveSocialFile, type MediaRules } from '@/server/social-file';
import { once } from '@/server/uploads';

// An image or a video for a social post (src/server/social-file.ts checks and stores it).
// With `more` the file is added after the first one (a carousel); DELETE ?media= takes one of those off again.
export const dynamic = 'force-dynamic';
const H = { 'cache-control': 'no-store' };
const err = (error: string, status: number) => Response.json({ error }, { status, headers: H });
export async function POST(req: Request) {
  const s = await getSession();
  if (!s || s.aal !== 'aal2') return err('Sign in first.', 401);
  let rules: MediaRules;
  try { rules = await read('staff', 'social_media_rules'); } catch (e) { return err(dbMessage(e), 403); }
  const fd = await readForm(req, (Math.max(rules.image_mb, rules.video_mb) + 1) * 1048576);
  if (fd === 'large') return err(`The file is larger than ${rules.video_mb} MB.`, 413);
  if (!fd) return err('Choose a file to upload.', 400);
  const file = fd.get('file'), id = String(fd.get('id') ?? ''), more = fd.get('more') === '1';
  if (!(file instanceof File) || !/^[0-9a-f-]{36}$/.test(id)) return err('Choose a file to upload.', 400);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const r = await once(`staff:${s.staff_id}`, 'social-media', req, () => saveSocialFile((kind, name, p) => (kind === 'do' ? write('staff', name, p) : read('staff', name, p)), rules, id, bytes, more));
  return 'error' in r ? err(r.error, r.status) : Response.json(r, { headers: H });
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
