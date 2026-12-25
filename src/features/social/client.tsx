'use client';
import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { MultiPhoto } from '@almash/kit/uploads/picker';
import { staffUploads } from '@/features/uploads/queue';

/** Add or replace the image or video of a post, or add files after it (a carousel): sent to /staff/social/media while the person
 *  carries on. The server reads the type and the video length from the bytes and checks the size caps (settings). Nothing is
 *  public: the platforms get a short-lived signed link when it publishes. */
export function MediaUpload({ postId, format, hasFile, imageMb, videoMb, videoSecs, more = false, already = 0 }: { postId: string; format: string; hasFile: boolean; imageMb: number; videoMb: number; videoSecs: number; more?: boolean; already?: number }) {
  const [st, setSt] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const group = `${more ? 'social-more' : 'social'}:${postId}`;
  const accept = format === 'image' ? 'image/jpeg,image/png' : format === 'video' ? 'video/mp4' : 'image/jpeg,image/png,video/mp4';
  const rule = format === 'image' ? `JPEG or PNG, up to ${imageMb} MB` : format === 'video' ? `MP4, up to ${videoMb} MB and ${videoSecs} seconds` : `JPEG or PNG up to ${imageMb} MB, or MP4 up to ${videoMb} MB and ${videoSecs} seconds`;
  useEffect(() => staffUploads.onSaved((g) => { if (g === group) setSt({ ok: 'Added. It is checked again before it can be approved.' }); }), [group]);
  const remove = () => start(async () => {
    staffUploads.clear(group);   // a file still on its way does not come back after it was removed
    try {
      const r = await fetch(`/staff/social/media?id=${postId}`, { method: 'DELETE' });
      const j = (await r.json().catch(() => ({ error: 'That did not work. Try again.' }))) as { ok?: string; error?: string };
      setSt(j);
      if (j.ok) router.refresh();
    } catch { setSt({ error: 'That did not finish. Check your connection and try again.' }); }
  });
  return (
    <div className="stack">
      <MultiPhoto box={staffUploads} group={group} sender="social" args={more ? { id: postId, more: '1' } : { id: postId }} label={more ? 'Add more files' : hasFile ? 'Replace the file' : 'Add the file'} hint={more ? `${rule} each. Choose several at once, in the order they show.` : rule}
        accept={accept} max={more ? 9 : 1} already={more ? already : 0} maxMb={accept.includes('video') ? Math.max(imageMb, videoMb) : imageMb} shrink={false} camera={false} alone chooseLabel={more ? 'Choose files' : 'Choose a file'} buttonClass="btn btn--sm" testId={more ? 'social-more' : 'social-file'} />
      {st?.error && <p className="alert" role="alert">{st.error}</p>}
      {st?.ok && <p className="ok-note" role="status">{st.ok}</p>}
      {hasFile && <div className="row"><button className="btn btn--sm btn--ghost" type="button" onClick={remove} disabled={pending} title={pending ? 'One moment: this is still working.' : undefined}>Remove the file</button></div>}
    </div>);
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
