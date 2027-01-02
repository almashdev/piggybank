import Link from 'next/link';
import { Badge, Do, when } from '@/features/portal/ui';
import { BulkBar } from '@/features/portal/bulk';
import { read } from '@/lib/server/session';
import { label } from '@/features/card/format';
import { DropMedia, MediaUpload } from './client';
import { addDays, dayOf, torontoDay, weekOf } from './week';

// The approval queue: one week at a time as a calendar, the exact text of each post on it, ticks for "Approve N selected"
// and one post open at a time with everything about it. Each tick carries the hash of the text on the screen, so a text
// that changed meanwhile is refused by the database and named.
interface Finding { code: string; msg: string }
interface V { id: string; post: string; title: string; pillar: string; format: string; kind: string; channel: string; channel_name: string; caption: string; hashtags: string; alt_text: string | null;
  final_text: string; hash: string; chars: number; max: number; lint: { errors: Finding[]; warnings: Finding[] }; disclaimers: string[]; disclaimer_off: string[]; override: boolean;
  second_needed: boolean; status: string; at: string; media_brief: string | null; media: { type: 'image' | 'video'; bytes: number; secs: number | null } | null; signups: number; url: string | null; mine_approved: boolean; approve_why?: string | null; thread: string[]; more: Array<{ id: string; type: 'image' | 'video'; bytes: number }>;
  approvals: Array<{ by: string; decision: string; second: boolean; note: string | null; at: string; current: boolean }> }
interface Rules { image_mb: number; video_mb: number; video_secs: number }
const STATUSES: Array<[string, string]> = [['open', 'Waiting'], ['scheduled', 'Scheduled'], ['manual_task', 'Post by hand'], ['published', 'Published'], ['failed', 'Failed'], ['missed', 'Missed'], ['all', 'All']];
const WAITING = ['draft', 'review', 'changes'];

export async function Queue({ base, status, id, week, approver }: { base: string; status: string; id?: string; week?: string; approver: boolean }) {
  const rows = await read<V[]>('staff', 'social_queue', { status: id ? 'all' : status, ...(id ? { id } : {}) });
  const href = (p: Record<string, string>) => `${base}?${new URLSearchParams({ view: 'queue', status, ...p })}`;
  const nav = <nav className="tabs tabs--small" aria-label="Status">{STATUSES.map(([v, l]) => <Link key={v} href={`${base}?view=queue&status=${v}`} aria-current={v === status ? 'page' : undefined}>{l}</Link>)}</nav>;
  if (id) return (<>{nav}<p><Link className="btn btn--sm" href={rows[0] ? href({ week: weekOf(rows[0].at) }) : href({})}>Back to the week</Link></p>
    {rows[0] ? <Post base={base} status={status} v={rows[0]} approver={approver} /> : <p className="empty">There is no post at this address. It may be older than 40 days.</p>}</>);
  const weeks = [...new Set(rows.map((r) => weekOf(r.at)))].sort(), at = week && weeks.includes(week) ? week : weeks[0], i = at ? weeks.indexOf(at) : -1;
  const now = rows.filter((r) => weekOf(r.at) === at), can = (v: V) => approver && WAITING.includes(v.status) && !v.mine_approved && !v.approve_why;
  return (<>
    {nav}
    {!approver && <p className="alert is-info">You can read and edit the queue. Admins and social approvers approve the posts.</p>}
    {!at && <p className="empty">{status === 'open' ? 'No posts waiting for approval.' : 'Nothing here.'}</p>}
    {at && <>
      <div className="weeknav">{i > 0 && <Link className="btn btn--sm" href={href({ week: weeks[i - 1]! })}>Earlier week</Link>}<h2>Week of {dayOf(at)}</h2>{i < weeks.length - 1 && <Link className="btn btn--sm" href={href({ week: weeks[i + 1]! })}>Later week</Link>}<span className="hint">{now.length} of {rows.length} posts</span></div>
      {now.some(can) && <BulkBar id="bulk-social" path={base} choices={[{ act: 'social_decide', label: 'Approve {n} selected', with: { decision: 'approve' }, ask: 'You approve the exact text of {n} posts as shown here. They go out at their times.' }]} />}
      <ol className="week" data-guide="social-week">{Array.from({ length: 7 }, (_, n) => addDays(at, n)).map((d) => { const day = now.filter((r) => torontoDay(r.at) === d); return (
        <li key={d} className={day.length ? 'week__day' : 'week__day week__day--none'}><h3>{dayOf(d, true)}</h3>
          {day.map((v) => <article key={v.id} className="week__post" data-row={v.id}>
            <p className="week__top">{can(v) && <label className="pick"><span className="sr">Choose {v.channel_name}, {v.title}</span><input type="checkbox" name="row" form="bulk-social" value={JSON.stringify({ id: v.id, hash: v.hash })} autoComplete="off" /></label>}<strong>{v.channel_name}</strong> <span className="hint">{when(v.at).slice(-5)}</span></p>
            <p className="tags"><Badge status={v.status} />{v.second_needed && <Badge status="needs two" />}{v.lint.errors.length > 0 && !['publishing', 'published'].includes(v.status) && <Badge status="fix first" />}</p>
            <p className="week__text" data-layout-ok>{v.final_text}</p>{(v.thread.length > 0 || v.more.length > 0) && <p className="hint">{[v.thread.length ? `${v.thread.length + 1} posts in the thread` : '', v.more.length ? `${v.more.length + 1} files` : ''].filter(Boolean).join(', ')}</p>}
            <Link href={href({ id: v.id })}>Open<span className="sr"> {v.channel_name}, {v.title}</span></Link></article>)}</li>); })}</ol></>}
  </>);
}

async function Post({ base, status, v, approver }: { base: string; status: string; v: V; approver: boolean }) {
  const path = `${base}?view=queue&status=${status}`, rules = await read<Rules>('staff', 'social_media_rules');
  return (<article className="panel" id={v.id}>
      <h2>{v.channel_name} · {when(v.at)} · {label(v.status)}</h2>
      <p className="hint">{v.title} · {label(v.pillar)} · {label(v.format)}{v.kind === 'paid' ? ' · paid' : ''}{v.second_needed ? ' · needs a second approval (owner or compliance)' : ''}</p>
      <div className="preview" aria-label={`What ${v.channel_name} shows`}>{v.final_text}</div>
      {v.thread.map((t, i) => <div key={i} className="preview" aria-label={`Post ${i + 2} of the thread`}><p className="hint">Post {i + 2} of {v.thread.length + 1}</p>{t}</div>)}
      <div className="preview-meta"><span className={v.chars > v.max ? 'count--over' : 'hint'}>{v.chars} of {v.max} characters</span>
        {v.disclaimers.map((d) => <span key={d} className="badge">Disclaimer: {label(d)}</span>)}</div>
      {v.media_brief && <p className="hint">Media brief: {v.media_brief}</p>}
      {(v.format === 'image' || v.format === 'video' || v.media) && <div className="card" aria-label="The file of this post">
        <h3>{v.format === 'video' ? 'Video' : v.format === 'image' ? 'Image' : 'Image or video'}</h3>
        {v.media ? <>
          {/* a private file served by the app after a permission check: the image optimiser cannot fetch it */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {v.media.type === 'image' ? <img className="media-preview" src={`/staff/social/media/${v.post}`} alt={v.alt_text ?? `Image for ${v.title}`} width={320} height={320} loading="lazy" /> : <video className="media-preview" src={`/staff/social/media/${v.post}`} controls preload="metadata" aria-label={`Video for ${v.title}`} />}
          <p className="hint">{label(v.media.type)}, {(v.media.bytes / 1048576).toFixed(1)} MB{v.media.secs ? `, ${v.media.secs} seconds` : ''}. <a href={`/staff/social/media/${v.post}`} download>Download</a></p>
        </> : ['publishing', 'published'].includes(v.status) ? <p className="hint">No file was kept with this post.</p> : <p className="alert" role="alert">No file yet. This post stays blocked until the {v.format === 'video' ? 'video' : 'image'} is added.</p>}
        {!['publishing', 'published'].includes(v.status) && <details><summary>{v.media ? 'Replace or remove the file' : 'Add the file'}</summary>
          <MediaUpload postId={v.post} format={v.format} hasFile={!!v.media} imageMb={rules.image_mb} videoMb={rules.video_mb} videoSecs={rules.video_secs} /></details>}
        {v.more.length > 0 && <ul className="carousel" aria-label="The other files of this post">{v.more.map((m, i) => <li key={m.id}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {m.type === 'image' ? <img src={`/staff/social/media/${m.id}?more=1`} alt={`File ${i + 2} of ${v.title}`} width={120} height={120} loading="lazy" /> : <video src={`/staff/social/media/${m.id}?more=1`} controls preload="metadata" aria-label={`Video ${i + 2} of ${v.title}`} />}
          {!['publishing', 'published'].includes(v.status) && <DropMedia media={m.id} n={i + 2} />}</li>)}</ul>}
        {v.media && !['publishing', 'published'].includes(v.status) && <details><summary>Add more files (a carousel, {v.more.length + 1} now)</summary>
          <MediaUpload more already={v.more.length} postId={v.post} format={v.format} hasFile={false} imageMb={rules.image_mb} videoMb={rules.video_mb} videoSecs={rules.video_secs} /></details>}
      </div>}
      {v.status === 'published' && <p className="hint">Sign-ups from this post: {v.signups}</p>}
      {!['publishing', 'published'].includes(v.status) && v.lint.errors.map((e, i) => <p key={`e${i}`} className="alert" role="alert">{e.msg}</p>)}
      {v.lint.warnings.map((w, i) => <p key={`w${i}`} className="hint">Note: {w.msg}</p>)}
      {v.approvals.length > 0 && <ul aria-label="Decisions">{v.approvals.map((a, i) => <li key={i} className="hint">{a.by} {a.decision === 'approve' ? (a.second ? 'gave the second approval' : 'approved') : `asked for changes: ${a.note ?? ''}`} {when(a.at)}{a.current ? '' : ' (an earlier text)'}</li>)}</ul>}
      {!approver && ['draft', 'review', 'changes'].includes(v.status) && <p className="hint">Waiting for an Admin or a social approver.</p>}
      {approver && ['draft', 'review', 'changes'].includes(v.status) && <div className="acts">
        {!v.mine_approved && v.approve_why && <p className="hint">{v.approve_why}</p>}
        {!v.mine_approved && !v.approve_why && <Do name="social_decide" path={path} set={{ id: v.id, hash: v.hash, decision: 'approve' }} submit={v.approvals.some((a) => a.current && a.decision === 'approve') ? 'Give the second approval' : 'Approve this text'} done="Approved." guide="social-approve" />}
        <Do name="social_decide" path={path} set={{ id: v.id, decision: 'changes' }} submit="Ask for changes" done="Sent back to the writer."><label className="sr" htmlFor={`n-${v.id}`}>What to change</label><input className="input" id={`n-${v.id}`} name="note" placeholder="What to change" required minLength={3} maxLength={400} /></Do></div>}
      {!['publishing', 'published'].includes(v.status) && <details><summary>Edit {['approved', 'scheduled'].includes(v.status) ? '(sends it back to review)' : ''}</summary>
        <Do name="social_edit" path={path} set={{ id: v.id, submit: true }} submit="Save and send for review" done="Saved." inline={false}>
          <label className="label" htmlFor={`c-${v.id}`}>Caption</label><textarea className="input" id={`c-${v.id}`} name="caption" defaultValue={v.caption} rows={4} maxLength={5000} required />
          {['x', 'threads'].includes(v.channel) && <><label className="label" htmlFor={`t-${v.id}`}>The rest of the thread (put --- on its own line between posts, empty for one post)</label><textarea className="input" id={`t-${v.id}`} name="thread" defaultValue={v.thread.join('\n---\n')} rows={4} maxLength={6000} /></>}
          <label className="label" htmlFor={`h-${v.id}`}>Hashtags (comma separated, without #)</label><input className="input" id={`h-${v.id}`} name="hashtags" defaultValue={v.hashtags} maxLength={300} />
          <label className="label" htmlFor={`a-${v.id}`}>Alt text</label><input className="input" id={`a-${v.id}`} name="alt_text" defaultValue={v.alt_text ?? ''} maxLength={500} />
          <p className="hint">Disclaimers are added for you and only the compliance role can remove one.</p></Do></details>}
      {v.status === 'manual_task' && <div className="card"><h3>Post it by hand</h3><ol><li>Download the media from the brief above.</li><li>Copy the caption exactly as shown.</li><li>Check the music rights.</li><li>Switch on the promotional-content disclosure.</li><li>Post it, then paste the link here.</li></ol>
        <Do name="social_manual_done" path={path} set={{ id: v.id }} submit="Mark as posted" done="Marked posted."><label className="sr" htmlFor={`u-${v.id}`}>Link of the live post</label><input className="input" id={`u-${v.id}`} name="url" type="url" inputMode="url" placeholder="https://" required /></Do></div>}
      {v.url && <p><a href={v.url} rel="noopener noreferrer" target="_blank">Open the live post</a></p>}
    </article>);
}
