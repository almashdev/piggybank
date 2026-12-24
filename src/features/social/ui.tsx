import Link from 'next/link';
import { Do, Head, Table, Tabs, Tiles, when } from '@/features/portal/ui';
import { getSession, read } from '@/lib/server/session';
import { label, usd } from '@/features/card/format';
import { DropMedia, MediaUpload } from '@/features/social/client';
import { SocialPlanView, type SocialFormProps, type SocialPlan } from '@almash/kit/social';
import { SITE } from '@/lib/site';

// The Social module (CARD_SPEC 7) for the Admin portal and the staff portal: the approval queue with each channel's
// exact preview, the calendar, a new post, manual TikTok tasks, channels and the kill switch, paid requests and the
// monthly report. Nothing is published without an approval record for the exact text (the database enforces it).
interface Finding { code: string; msg: string }
interface V { id: string; post: string; title: string; pillar: string; format: string; kind: string; channel: string; channel_name: string; caption: string; hashtags: string; alt_text: string | null;
  final_text: string; hash: string; chars: number; max: number; lint: { errors: Finding[]; warnings: Finding[] }; disclaimers: string[]; disclaimer_off: string[]; override: boolean;
  second_needed: boolean; status: string; at: string; media_brief: string | null; media: { type: 'image' | 'video'; bytes: number; secs: number | null } | null; signups: number; url: string | null; mine_approved: boolean; thread: string[]; more: Array<{ id: string; type: 'image' | 'video'; bytes: number }>;
  approvals: Array<{ by: string; decision: string; second: boolean; note: string | null; at: string; current: boolean }> }
interface Msg { id: string; channel: string; channel_name: string; kind: 'comment' | 'dm'; author: string; body: string; at: string; route: 'auto' | 'staff'; why: string; status: string; reply_text: string | null; auto: boolean;
  by: string | null; replied_at: string | null; due_at: string | null; mins_left: number | null; error: string | null }
interface Rules { image_mb: number; video_mb: number; video_secs: number }
interface Ch { id: string; name: string; handle: string | null; status: string; mode: string; audited: boolean; token_expires_at: string | null; quota_left: number | null; last_publish_at: string | null; last_error: string | null; spend_cents: number | null }
interface Paid { id: string; variant: string; channel: string; title: string; kind: string; budget_cents: number; days: number; geo: string; status: string; spent_cents: number; note: string | null; by: string; mine: boolean; at: string }
interface Report { month: string; published: number; signups: number; topups: number; posts: Array<{ id: string; title: string; channel: string; at: string; signups: number; topups: number; url: string | null }>; by_pillar: Array<{ pillar: string; posts: number; engagements: number; signups: number }>; by_channel: Array<{ channel: string; posts: number; impressions: number; engagements: number; signups: number; best_hour: number | null; best_format: string | null }>;
  top: Array<{ title: string; channel: string; engagements: number; signups: number; url: string | null }>; drop: Array<{ title: string; channel: string; engagements: number }>; x_spend_cents: number | null; cost_per_signup_cents: number | null;
  calendar: { month: string; why: string; mix: Record<string, number> } | null }
const PILLARS: Array<[string, string]> = [['product', 'Product and how-to'], ['rewards', 'Rewards and perks'], ['trust', 'Trust and transparency'], ['culture', 'Culture and the pig'], ['community', 'Community and referral']];
const CHANNELS: Array<[string, string]> = [['x', 'X'], ['telegram_channel', 'Telegram channel'], ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['threads', 'Threads'], ['tiktok', 'TikTok']];
const STATUSES: Array<[string, string]> = [['open', 'Waiting'], ['scheduled', 'Scheduled'], ['manual_task', 'Post by hand'], ['published', 'Published'], ['failed', 'Failed'], ['missed', 'Missed'], ['all', 'All']];

const APPROVERS = 'Admins and social approvers';
/** Who decides about posts and answers people. The database asks the same question (app._social_staff). */
async function mayApprove(): Promise<boolean> {
  const s = await getSession();
  return !!s && (s.role === 'admin' || s.role === 'super_admin' || (await read<{ social_approver?: boolean }>('staff', 'whoami').then((w) => w.social_approver === true, () => false)));
}

export async function SocialPage({ base, admin, view, status, id, month }: { base: string; admin: boolean; view: string; status: string; id?: string; month?: string }) {
  const tabs: Array<[string, string]> = [['queue', 'Approval queue'], ['plan', 'Monthly plan'], ['new', 'New post'], ['channels', 'Channels'], ['inbox', 'Inbox'], ['report', 'Results'], ...(admin ? [['paid', 'Paid requests'] as [string, string]] : [])];
  return (<>
    <Head title="Social" purpose="The monthly calendar, approval per post and per channel, publishing to X, Telegram, Instagram, Facebook, Threads and TikTok, paid requests and results. Nothing posts without an approval of its exact text." topics={['social']} />
    <Tabs base={base} name="view" value={view} options={tabs} />
    {view === 'queue' && <Queue base={base} status={status} id={id} />}
    {view === 'plan' && <PlanView base={base} month={month} />}
    {view === 'new' && <NewPost base={base} />}
    {view === 'channels' && <Channels base={base} admin={admin} />}
    {view === 'inbox' && <InboxView base={base} status={status} />}
    {view === 'report' && <ReportView />}
    {view === 'paid' && admin && <PaidView base={base} />}
  </>);
}

async function Queue({ base, status, id }: { base: string; status: string; id?: string }) {
  const [rows, rules] = await Promise.all([read<V[]>('staff', 'social_queue', { status, ...(id ? { id } : {}) }), read<Rules>('staff', 'social_media_rules')]);
  const path = `${base}?view=queue&status=${status}`, approver = await mayApprove();
  return (<>
    <nav className="tabs" aria-label="Status">{STATUSES.map(([v, l]) => <Link key={v} href={`${base}?view=queue&status=${v}`} aria-current={v === status ? 'page' : undefined}>{l}</Link>)}</nav>
    {!rows.length && <p className="empty">{status === 'open' ? 'No posts waiting for approval.' : 'Nothing here.'}</p>}
    {rows.map((v) => <article key={v.id} className="panel" id={v.id}>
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
        </> : <p className="alert" role="alert">No file yet. This post stays blocked until the {v.format === 'video' ? 'video' : 'image'} is added.</p>}
        {!['publishing', 'published'].includes(v.status) && <details><summary>{v.media ? 'Replace or remove the file' : 'Add the file'}</summary>
          <MediaUpload postId={v.post} format={v.format} hasFile={!!v.media} imageMb={rules.image_mb} videoMb={rules.video_mb} videoSecs={rules.video_secs} /></details>}
        {v.more.length > 0 && <ul className="carousel" aria-label="The other files of this post">{v.more.map((m, i) => <li key={m.id}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {m.type === 'image' ? <img src={`/staff/social/media/${m.id}?more=1`} alt={`File ${i + 2} of ${v.title}`} width={120} height={120} loading="lazy" /> : <video src={`/staff/social/media/${m.id}?more=1`} controls preload="metadata" aria-label={`Video ${i + 2} of ${v.title}`} />}
          {!['publishing', 'published'].includes(v.status) && <DropMedia media={m.id} n={i + 2} />}</li>)}</ul>}
        {v.media && !['publishing', 'published'].includes(v.status) && <details><summary>Add more files (a carousel, {v.more.length + 1} now)</summary>
          <MediaUpload more postId={v.post} format={v.format} hasFile={false} imageMb={rules.image_mb} videoMb={rules.video_mb} videoSecs={rules.video_secs} /></details>}
      </div>}
      {v.status === 'published' && <p className="hint">Sign-ups from this post: {v.signups}</p>}
      {v.lint.errors.map((e, i) => <p key={`e${i}`} className="alert" role="alert">{e.msg}</p>)}
      {v.lint.warnings.map((w, i) => <p key={`w${i}`} className="hint">Note: {w.msg}</p>)}
      {v.approvals.length > 0 && <ul aria-label="Decisions">{v.approvals.map((a, i) => <li key={i} className="hint">{a.by} {a.decision === 'approve' ? (a.second ? 'gave the second approval' : 'approved') : `asked for changes: ${a.note ?? ''}`} {when(a.at)}{a.current ? '' : ' (an earlier text)'}</li>)}</ul>}
      {!approver && ['draft', 'review', 'changes'].includes(v.status) && <p className="hint">{APPROVERS} approve the text.</p>}
      {approver && ['draft', 'review', 'changes'].includes(v.status) && <div className="row">
        {!v.mine_approved && <Do name="social_decide" path={path} set={{ id: v.id, hash: v.hash, decision: 'approve' }} submit={v.approvals.some((a) => a.current && a.decision === 'approve') ? 'Give the second approval' : 'Approve this text'} done="Approved." />}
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
    </article>)}
  </>);
}

const PLAN_INTRO = 'On the 20th next month\'s posts are written for each channel. Edit, write again, approve or set aside each one. An approved post moves to the approval queue, where its exact text is approved before it goes out.';
// The monthly plan from the shared kit (REQ-008): each channel's posts for next month. An approved post moves to the
// approval queue, where its exact text is approved before it is published.
// Posts go out by themselves once their text is approved: only a post to post by hand (or a failed one) is marked posted here.
async function PlanView({ base, month }: { base: string; month?: string }) {
  const plan = await read<Omit<SocialPlan, 'rows'> & { rows: Array<SocialPlan['rows'][number] & { by_hand: boolean }> }>('staff', 'social_plan', month ? { month } : {});
  const path = `${base}?view=plan&month=${plan.month}`;
  const byHand = new Set(plan.rows.filter((r) => r.by_hand).map((r) => r.id));
  const approver = await mayApprove();
  const Form = ({ label, hidden, children }: SocialFormProps) => (!approver || (hidden.do === 'posted' && !byHand.has(hidden.id)) ? null
    : <Do name="social_plan_decide" path={path} set={hidden} submit={label} done="Saved." inline={!children}>{children}</Do>);
  return (<>
    <section className="panel"><h2>Calendar</h2><p className="hint">{PLAN_INTRO}</p>
      {approver ? <Do name="social_generate" path={`${base}?view=plan`} submit="Make next month's calendar" done="Made. The posts wait for review below." /> : <p className="hint">{APPROVERS} make the calendar and decide on each post.</p>}</section>
    <SocialPlanView plan={plan} origin={SITE.origin} monthHref={(m) => `${base}?view=plan&month=${m}`} Form={Form} />
  </>);
}

function NewPost({ base }: { base: string }) {
  return (<section className="panel"><h2>New post</h2><p className="hint">A post outside the calendar. It goes to review on every channel you pick; each channel is approved on its own.</p>
    <Do name="social_post_new" path={`${base}?view=queue`} submit="Send for review" done="Sent for review. Find it in the approval queue." inline={false}>
      <label className="label" htmlFor="np-pillar">Pillar</label><select className="input" id="np-pillar" name="pillar" defaultValue="product">{PILLARS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      <label className="label" htmlFor="np-kind">Organic or paid</label><select className="input" id="np-kind" name="kind" defaultValue="organic"><option value="organic">Organic</option><option value="paid">Paid (a boost or ad request follows)</option></select>
      <label className="label" htmlFor="np-format">Format</label><select className="input" id="np-format" name="format" defaultValue="text"><option value="text">Text</option><option value="image">Image or carousel</option><option value="video">Short video</option><option value="telegram">Telegram post or poll</option></select>
      <label className="label" htmlFor="np-title">Title (for the team)</label><input className="input" id="np-title" name="title" maxLength={120} />
      <label className="label" htmlFor="np-caption">Caption</label><textarea className="input" id="np-caption" name="caption" rows={4} required minLength={10} maxLength={5000} />
      <label className="label" htmlFor="np-link">Link (piggybank.cards only, optional)</label><input className="input" id="np-link" name="link" type="url" inputMode="url" placeholder="https://piggybank.cards/fees" />
      <label className="label" htmlFor="np-brief">Media brief (optional)</label><input className="input" id="np-brief" name="media_brief" maxLength={500} />
      <label className="label" htmlFor="np-at">When (audience time zone, Toronto by default)</label><input className="input" id="np-at" name="at" type="datetime-local" required />
      <fieldset className="stack"><legend>Channels</legend>{CHANNELS.map(([v, l]) => <label key={v} className="row"><input type="checkbox" name={`b:ch_${v}`} /> {l}</label>)}</fieldset>
    </Do></section>);
}

async function Channels({ base, admin }: { base: string; admin: boolean }) {
  const d = await read<{ paused: string | null; channels: Ch[]; x_cap_usd: number }>('staff', 'social_channels');
  const path = `${base}?view=channels`;
  return (<>
    <section className="panel"><h2>Kill switch</h2>
      {d.paused ? <p className="alert">Scheduled posts are {d.paused}.</p> : <p>Scheduled posts go out on time. A major outage on the status page pauses them by itself.</p>}
      {admin ? <Do tier="admin" name="social_pause" path={path} set={{ paused: !d.paused }} submit={d.paused ? 'Resume scheduled posts' : 'Pause all scheduled posts'} done="Saved." /> : <p className="hint">Admins pause and resume posting (also /a_social_pause in the bot).</p>}</section>
    <section className="panel"><h2>Channels</h2><p className="hint">Tokens live in the server&apos;s secrets. X spend this month is checked against the {usd(d.x_cap_usd * 100)} cap alert. TikTok posts become tasks to post by hand until its audit passes.</p>
      <Table rows={d.channels} rowKey={(c) => c.id} empty="No channels." cols={[{ label: 'Channel', cell: (c) => `${c.name}${c.handle ? ` (${c.handle})` : ''}` },
        { label: 'State', cell: (c) => <span className={`badge badge--${c.status === 'connected' ? 'ok' : c.status === 'off' ? 'queued' : 'failed'}`}>{c.status === 'expired' ? 'Token expired: reconnect' : label(c.status)}</span> },
        { label: 'Posting', cell: (c) => (c.mode === 'manual' || !c.audited ? 'By hand' : 'Automatic') }, { label: 'Last post', cell: (c) => (c.last_publish_at ? when(c.last_publish_at) : 'none yet') },
        { label: 'Quota left', cell: (c) => c.quota_left ?? '' }, { label: 'Spend', cell: (c) => (c.spend_cents ? usd(c.spend_cents) : '') }, { label: 'Last error', cell: (c) => c.last_error ?? '' },
        ...(admin ? [{ label: '', cell: (c: Ch) => <Do tier="admin" name="social_channel_set" path={path} set={{ id: c.id, mode: c.mode === 'api' ? 'manual' : 'api', ...(c.id === 'tiktok' ? { audited: !c.audited } : {}) }} submit={c.mode === 'api' ? 'Post by hand' : 'Post automatically'} done="Saved." /> }] : [])]} /></section>
  </>);
}

async function PaidView({ base }: { base: string }) {
  const rows = await read<Paid[]>('admin', 'social_paid');
  const path = `${base}?view=paid`;
  return (<>
    <section className="panel"><h2>Request a boost or an ad</h2><p className="hint">Paid posts are records for the team: a second Admin approves, a person runs it in the platform and records the spend. Never the UK, EU or Australia; Meta waits for its written permission.</p>
      <Do tier="admin" name="social_paid_new" path={path} submit="Request" done="Requested. A second Admin decides." inline={false}>
        <label className="label" htmlFor="pd-v">Approved post (its id from the queue)</label><input className="input" id="pd-v" name="variant" required pattern="[0-9a-f-]{36}" />
        <label className="label" htmlFor="pd-k">Kind</label><select className="input" id="pd-k" name="kind" defaultValue="boost"><option value="boost">Boost</option><option value="ad">Ad</option><option value="influencer">Paid partnership</option></select>
        <label className="label" htmlFor="pd-b">Budget (USD)</label><input className="input" id="pd-b" name="n:budget_usd" inputMode="decimal" required />
        <label className="label" htmlFor="pd-d">Days</label><input className="input" id="pd-d" name="n:days" inputMode="numeric" defaultValue="7" />
        <label className="label" htmlFor="pd-g">Countries (two-letter codes, comma separated)</label><input className="input" id="pd-g" name="geo" placeholder="US,CA" required /></Do></section>
    <section className="panel"><h2>Paid requests</h2>
      <Table rows={rows} rowKey={(r) => r.id} empty="No paid requests yet." cols={[{ label: 'Post', cell: (r) => `${r.title} (${r.channel})` }, { label: 'Budget', cell: (r) => `${usd(r.budget_cents)} over ${r.days} days` }, { label: 'Where', cell: (r) => r.geo },
        { label: 'Status', cell: (r) => `${label(r.status)}${r.spent_cents ? `, spent ${usd(r.spent_cents)}` : ''}` }, { label: 'Asked by', cell: (r) => r.by },
        { label: '', cell: (r) => <span className="row">
          {r.status === 'requested' && !r.mine && <><Do tier="admin" name="social_paid_set" path={path} set={{ id: r.id, status: 'approved' }} submit="Approve" done="Approved." /><Do tier="admin" name="social_paid_set" path={path} set={{ id: r.id, status: 'refused' }} submit="Refuse" done="Refused." /></>}
          {r.status === 'approved' && <Do tier="admin" name="social_paid_set" path={path} set={{ id: r.id, status: 'running' }} submit="It is running" done="Saved." />}
          {r.status === 'running' && <Do tier="admin" name="social_paid_set" path={path} set={{ id: r.id, status: 'done' }} submit="Done" done="Saved."><label className="sr" htmlFor={`sp-${r.id}`}>Spent (USD)</label><input className="input" id={`sp-${r.id}`} name="spent_usd" inputMode="decimal" placeholder="Spent USD" required /></Do>}
        </span> }]} /></section>
  </>);
}

async function ReportView() {
  const r = await read<Report>('staff', 'social_report');
  return (<>
    <Tiles items={[{ k: 'Published this month', v: r.published }, { k: 'Sign-ups from posts', v: r.signups }, { k: 'First top-ups from posts', v: r.topups }, { k: 'X spend', v: usd(r.x_spend_cents ?? 0) }, { k: 'X cost per sign-up', v: r.cost_per_signup_cents === null ? 'none yet' : usd(r.cost_per_signup_cents) }]} />
    <section className="panel"><h2>Sign-ups per post</h2><p className="hint">Each post link carries its own tag. A sign-up counts for the post whose link the person first came from; a first top-up counts when that person tops up.</p>
      <Table rows={r.posts} rowKey={(p) => p.id} empty="No published posts this month yet." cols={[{ label: 'Post', cell: (p) => (p.url ? <a href={p.url} rel="noopener noreferrer" target="_blank">{p.title}</a> : p.title) }, { label: 'Channel', cell: (p) => label(p.channel) },
        { label: 'Day', cell: (p) => when(p.at) }, { label: 'Sign-ups', cell: (p) => p.signups }, { label: 'First top-ups', cell: (p) => p.topups }]} /></section>
    <section className="panel"><h2>By channel</h2><Table rows={r.by_channel} rowKey={(c) => c.channel} empty="No published posts this month yet." cols={[{ label: 'Channel', cell: (c) => label(c.channel) }, { label: 'Posts', cell: (c) => c.posts },
      { label: 'Seen', cell: (c) => c.impressions }, { label: 'Engaged', cell: (c) => c.engagements }, { label: 'Sign-ups', cell: (c) => c.signups }, { label: 'Peak hour', cell: (c) => (c.best_hour === null ? '' : `${c.best_hour}:00`) }, { label: 'Leading format', cell: (c) => label(c.best_format ?? '') }]} /></section>
    <section className="panel"><h2>By pillar</h2><Table rows={r.by_pillar} rowKey={(p) => p.pillar} empty="No results yet." cols={[{ label: 'Pillar', cell: (p) => label(p.pillar) }, { label: 'Posts', cell: (p) => p.posts }, { label: 'Engaged', cell: (p) => p.engagements }, { label: 'Sign-ups', cell: (p) => p.signups }]} /></section>
    <section className="panel"><h2>Top 5 posts</h2><Table rows={r.top} rowKey={(t) => t.title + t.channel} empty="No results yet." cols={[{ label: 'Post', cell: (t) => (t.url ? <a href={t.url} rel="noopener noreferrer" target="_blank">{t.title}</a> : t.title) }, { label: 'Channel', cell: (t) => label(t.channel) }, { label: 'Engaged', cell: (t) => t.engagements }, { label: 'Sign-ups', cell: (t) => t.signups }]} />
      {r.drop.length > 0 && <p className="hint">What to drop: {r.drop.map((d) => `${d.title} (${label(d.channel)})`).join(', ')}.</p>}</section>
    {r.calendar && <section className="panel"><h2>Why next month&apos;s calendar looks this way</h2><p>{r.calendar.why}</p><p className="hint">Mix: {Object.entries(r.calendar.mix).map(([k, v]) => `${label(k)} ${v}%`).join(' · ')}</p></section>}
  </>);
}

const left = (m: number) => (m < 0 ? `overdue by ${Math.abs(m) >= 60 ? `${Math.floor(Math.abs(m) / 60)} h ${Math.abs(m) % 60} min` : `${Math.abs(m)} min`}` : m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min left` : `${m} min left`);

/** Comments and DMs from every channel in one list (CARD_SPEC 7.4). Basic questions get a labelled AI answer; the rest wait here
 *  with the time left to reply. */
async function InboxView({ base, status }: { base: string; status: string }) {
  const st = ['open', 'auto', 'all'].includes(status) ? status : 'open';
  if (!(await mayApprove())) return <p className="empty">{APPROVERS} read and answer these messages. Ask an Admin to add you.</p>;
  const rows = await read<Msg[]>('staff', 'social_inbox', { status: st });
  const path = `${base}?view=inbox&status=${st}`;
  return (<>
    <nav className="tabs" aria-label="Messages">{([['open', 'Waiting for a person'], ['auto', 'Answered by AI'], ['all', 'All']] as const).map(([v, l]) => <Link key={v} href={`${base}?view=inbox&status=${v}`} aria-current={v === st ? 'page' : undefined}>{l}</Link>)}</nav>
    <p className="hint">Basic questions about fees, getting a card, top-ups, rewards and whether we are official get a ready answer that says it is an AI reply. A message about a person&apos;s own balance, card or account is never answered by AI: it waits here for a person, with the time left to reply.</p>
    {!rows.length && <p className="empty">{st === 'open' ? 'No messages waiting for a reply.' : 'Nothing here.'}</p>}
    {rows.map((m) => <article key={m.id} className="panel" id={m.id}>
      <h2>{m.channel_name} · {m.kind === 'dm' ? 'Direct message' : 'Comment'} · {m.author}</h2>
      <p className="hint">{when(m.at)}{m.status === 'open' && m.mins_left !== null && <> · <strong className={m.mins_left < 0 ? 'count--over' : undefined}>Reply by {when(m.due_at ?? m.at)}, {left(m.mins_left)}</strong></>}</p>
      <p className="preview">{m.body}</p>
      {m.status === 'open' && <><p className="hint">Why it is here: {m.why}</p>
        <div className="row">
          <Do name="social_inbox_reply" path={path} set={{ id: m.id }} submit="Send the reply" done="Queued. It goes out within a few minutes." inline={false}>
            <label className="label" htmlFor={`r-${m.id}`}>Your reply</label><textarea className="input" id={`r-${m.id}`} name="body" rows={3} maxLength={1000} enterKeyHint="send" required /></Do>
          <Do name="social_inbox_close" path={path} set={{ id: m.id }} submit="No reply needed" done="Closed." /></div></>}
      {m.reply_text && <div className="card"><p className="hint">{m.auto ? 'AI reply' : `Reply by ${m.by ?? 'staff'}`}{m.replied_at ? `, sent ${when(m.replied_at)}` : ', waiting to be sent'}</p><p>{m.reply_text}</p></div>}
      {m.status === 'closed' && !m.reply_text && <p className="hint">Closed by {m.by ?? 'staff'}, no reply needed.</p>}
      {m.error && <p className="hint">Last send problem: {m.error}</p>}
    </article>)}
  </>);
}
