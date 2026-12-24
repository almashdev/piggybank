'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

/** Add or replace the image or video of a post: sent to /staff/social/media, which reads the type and the video length from the
 *  bytes and checks the size caps (settings). Nothing is public: the platforms get a short-lived signed link when it publishes. */
export function MediaUpload({ postId, format, hasFile, imageMb, videoMb, videoSecs, more = false }: { postId: string; format: string; hasFile: boolean; imageMb: number; videoMb: number; videoSecs: number; more?: boolean }) {
  const [st, setSt] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const accept = format === 'image' ? 'image/jpeg,image/png' : format === 'video' ? 'video/mp4' : 'image/jpeg,image/png,video/mp4';
  const rule = format === 'image' ? `JPEG or PNG, up to ${imageMb} MB` : format === 'video' ? `MP4, up to ${videoMb} MB and ${videoSecs} seconds` : `JPEG or PNG up to ${imageMb} MB, or MP4 up to ${videoMb} MB and ${videoSecs} seconds`;
  const send = (fd: FormData) => start(async () => {
    const f = fd.get('file');
    if (!(f instanceof File) || f.size === 0) { setSt({ error: 'Choose a file first.' }); return; }
    if (f.size > Math.max(imageMb, videoMb) * 1048576) { setSt({ error: `The file is larger than ${Math.max(imageMb, videoMb)} MB.` }); return; }
    try {
      const r = await fetch('/staff/social/media', { method: 'POST', body: fd });
      const j = (await r.json().catch(() => ({ error: 'The upload did not finish. Try again.' }))) as { ok?: string; error?: string };
      setSt(j);
      if (j.ok) router.refresh();
    } catch { setSt({ error: 'The upload did not finish. Check your connection and try again.' }); }
  });
  const remove = () => start(async () => {
    try {
      const r = await fetch(`/staff/social/media?id=${postId}`, { method: 'DELETE' });
      const j = (await r.json().catch(() => ({ error: 'That did not work. Try again.' }))) as { ok?: string; error?: string };
      setSt(j);
      if (j.ok) router.refresh();
    } catch { setSt({ error: 'That did not finish. Check your connection and try again.' }); }
  });
  return (
    <form action={send} className="stack" encType="multipart/form-data">
      <input type="hidden" name="id" value={postId} />
      {more && <input type="hidden" name="more" value="1" />}
      <div className="field"><label className="label" htmlFor={`${more ? 'mm' : 'mu'}-${postId}`}>{more ? 'Add one more file' : hasFile ? 'Replace the file' : 'Add the file'} ({rule})</label>
        <input className="input" id={`${more ? 'mm' : 'mu'}-${postId}`} name="file" type="file" accept={accept} required /></div>
      {st?.error && <p className="alert" role="alert">{st.error}</p>}
      {st?.ok && <p className="ok-note" role="status">{st.ok}</p>}
      <div className="row">
        <button className={`btn btn--sm${st?.ok ? ' is-done' : ''}`} type="submit" disabled={pending} title={pending ? 'One moment: this is still working.' : undefined}>{pending ? 'Uploading' : more ? 'Add' : hasFile ? 'Replace' : 'Upload'}</button>
        {hasFile && <button className="btn btn--sm btn--ghost" type="button" onClick={remove} disabled={pending} title={pending ? 'One moment: this is still working.' : undefined}>Remove the file</button>}
      </div>
    </form>);
}

/** Take one of the extra files of a carousel off the post. */
export function DropMedia({ media, n }: { media: string; n: number }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const drop = () => start(async () => {
    try {
      const r = await fetch(`/staff/social/media?media=${media}`, { method: 'DELETE' }), j = (await r.json().catch(() => ({ error: 'That did not work. Try again.' }))) as { ok?: string; error?: string };
      if (j.ok) router.refresh(); else setError(j.error ?? 'That did not work. Try again.');
    } catch { setError('That did not finish. Check your connection and try again.'); }
  });
  return <><button className="btn btn--sm btn--ghost" type="button" onClick={drop} disabled={pending} aria-label={`Remove file ${n}`} title={pending ? 'One moment: this is still working.' : undefined}>Remove</button>{error && <p className="alert" role="alert">{error}</p>}</>;
}
