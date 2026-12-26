import Link from 'next/link';
import { Cards, Do, Head, Table, Tabs, Tiles, when } from '@/features/portal/ui';
import { getSession, read } from '@/lib/server/session';
import { label, usd } from '@/features/card/format';
import { Queue } from './Queue';
import { SocialPlanView, type SocialFormProps, type SocialPlan } from '@almash/kit/social';
import { SITE } from '@/lib/site';

// The Social module (CARD_SPEC 7) for the Admin portal and the staff portal: the approval queue with each channel's
// exact preview, the calendar, a new post, manual TikTok tasks, channels and the kill switch, paid requests and the
// monthly report. Nothing is published without an approval record for the exact text (the database enforces it).
interface Msg { id: string; channel_name: string; kind: 'comment' | 'dm'; author: string; body: string; at: string; reply_text: string | null; replied_at: string | null; error: string | null }
interface Ch { id: string; name: string; handle: string | null; status: string; mode: string; audited: boolean; token_expires_at: string | null; quota_left: number | null; last_publish_at: string | null; last_error: string | null; spend_cents: number | null }
interface Paid { id: string; variant: string; channel: string; title: string; kind: string; budget_cents: number; days: number; geo: string; status: string; spent_cents: number; note: string | null; by: string; mine: boolean; at: string }
interface Report { month: string; published: number; signups: number; topups: number; posts: Array<{ id: string; title: string; channel: string; at: string; signups: number; topups: number; url: string | null }>; by_pillar: Array<{ pillar: string; posts: number; engagements: number; signups: number }>; by_channel: Array<{ channel: string; posts: number; impressions: number; engagements: number; signups: number; best_hour: number | null; best_format: string | null }>;
  top: Array<{ title: string; channel: string; engagements: number; signups: number; url: string | null }>; drop: Array<{ title: string; channel: string; engagements: number }>; x_spend_cents: number | null; cost_per_signup_cents: number | null;
  calendar: { month: string; why: string; mix: Record<string, number> } | null }
const PILLARS: Array<[string, string]> = [['product', 'Product and how-to'], ['rewards', 'Rewards and perks'], ['trust', 'Trust and transparency'], ['culture', 'Culture and the pig'], ['community', 'Community and referral']];
const CHANNELS: Array<[string, string]> = [['x', 'X'], ['telegram_channel', 'Telegram channel'], ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['threads', 'Threads'], ['tiktok', 'TikTok']];

export async function SocialPage({ base, admin, view: asked, status, id, month, week }: { base: string; admin: boolean; view: string; status: string; id?: string; month?: string; week?: string }) {
  const [who, me] = await Promise.all([read<{ social?: boolean }>('staff', 'whoami'), getSession()]), approver = who.social ?? false, growth = me?.role === 'growth', view = asked === 'inbox' ? 'answers' : asked;   // the old address of the messages
  const tabs: Array<[string, string]> = [['queue', 'Approval queue'], ['plan', 'Monthly plan'], ['new', 'New post'], ['channels', 'Channels'], ['answers', 'AI answers'], ['report', 'Results'], ...(admin ? [['paid', 'Paid requests'] as [string, string]] : [])];
  return (<>
    <Head title="Social" purpose="The posting calendar. Nothing posts without an approval of its exact text." topics={['social']} />
    <Tabs base={base} name="view" value={view} options={tabs} />
    {view === 'queue' && <Queue base={base} status={status} id={id} week={week} approver={approver} />}
    {view === 'plan' && <PlanView base={base} month={month} approver={approver} />}
    {view === 'new' && <NewPost base={base} />}
    {view === 'channels' && <Channels base={base} admin={admin} />}
    {view === 'answers' && <AnswersView approver={approver} base={base} desk={growth} />}
    {view === 'report' && <ReportView />}
    {view === 'paid' && admin && <PaidView base={base} />}
  </>);
}

const PLAN_INTRO = 'On the 20th next month\'s posts are written for each channel. Edit, write again, approve or set aside each one. An approved post moves to the approval queue, where its exact text is approved before it goes out.';
// The monthly plan from the shared kit (REQ-008): each channel's posts for next month. An approved post moves to the
// approval queue, where its exact text is approved before it is published.
// Posts go out by themselves once their text is approved: only a post to post by hand (or a failed one) is marked posted here.
async function PlanView({ base, month, approver }: { base: string; month?: string; approver: boolean }) {
  const plan = await read<Omit<SocialPlan, 'rows'> & { next_made: boolean; rows: Array<SocialPlan['rows'][number] & { by_hand: boolean }> }>('staff', 'social_plan', month ? { month } : {});
  const path = `${base}?view=plan&month=${plan.month}`;
  const byHand = new Set(plan.rows.filter((r) => r.by_hand).map((r) => r.id));
  const Form = ({ label, hidden, quiet, children }: SocialFormProps) => (!approver || (hidden.do === 'posted' && !byHand.has(hidden.id)) ? null
    : <Do name="social_plan_decide" path={path} set={hidden} submit={label} quiet={quiet} done="Saved." inline={!children}>{children}</Do>);
  return (<>
    <section className="panel"><h2>Calendar</h2><p className="hint">{PLAN_INTRO}</p>
      {!approver && <p className="alert is-info">You can read the plan here. Admins and social approvers approve, edit and set posts aside.</p>}
      {approver && plan.next_made && <p className="hint">The calendar of next month is made.</p>}
      {approver && !plan.next_made && <Do name="social_generate" path={`${base}?view=plan`} submit="Make next month's calendar" done="Made. The posts wait for review below." />}</section>
    <SocialPlanView plan={{ ...plan, rows: plan.rows.map((r) => ({ ...r, channel: r.channel === 'telegram' ? 'Telegram' : r.channel })) }} origin={SITE.origin} monthHref={(m) => `${base}?view=plan&month=${m}`} Form={Form} />
  </>);
}

function NewPost({ base }: { base: string }) {
  return (<section className="panel"><h2>New post</h2><p className="hint">A post outside the calendar. It goes to review on every channel you pick; each channel is approved on its own.</p>
    <Do name="social_post_new" path={`${base}?view=queue`} submit="Send for review" done="Sent for review. It is in the approval queue, in the week you chose." inline={false}>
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
  const posts = (await Promise.all(['scheduled', 'published'].map((status) => read<Array<{ id: string; title: string; channel: string; channel_name: string; at: string }>>('staff', 'social_queue', { status })))).flat().filter((v) => v.channel !== 'telegram_channel');
  const path = `${base}?view=paid`;
  return (<>
    <section className="panel"><h2>Request a boost or an ad</h2><p className="hint">Paid posts are records for the team: a second Admin approves, a person runs it in the platform and records the spend. Never the UK, EU or Australia; Meta waits for its written permission.</p>
      {!posts.length ? <p className="empty">Approve a post first. Then it can be promoted here.</p> : <Do tier="admin" name="social_paid_new" path={path} submit="Request" done="Requested. A second Admin decides." inline={false}>
        <label className="label" htmlFor="pd-v">Approved post</label><select className="input" id="pd-v" name="variant" required defaultValue=""><option value="" disabled>Choose a post</option>{posts.map((v) => <option key={v.id} value={v.id}>{`${when(v.at)}, ${v.channel_name}: ${v.title}`}</option>)}</select>
        <label className="label" htmlFor="pd-k">Kind</label><select className="input" id="pd-k" name="kind" defaultValue="boost"><option value="boost">Boost</option><option value="ad">Ad</option><option value="influencer">Paid partnership</option></select>
        <label className="label" htmlFor="pd-b">Budget (USD)</label><input className="input" id="pd-b" name="n:budget_usd" inputMode="decimal" required />
        <label className="label" htmlFor="pd-d">Days</label><input className="input" id="pd-d" name="n:days" inputMode="numeric" defaultValue="7" />
        <label className="label" htmlFor="pd-g">Countries (two-letter codes, comma separated)</label><input className="input" id="pd-g" name="geo" placeholder="US,CA" required /></Do>}</section>
    <section className="panel"><h2>Paid requests</h2>
      <Table rows={rows} rowKey={(r) => r.id} empty="No paid requests yet." cols={[{ label: 'Post', cell: (r) => `${r.title} (${r.channel})` }, { label: 'Budget', cell: (r) => `${usd(r.budget_cents)} over ${r.days} days` }, { label: 'Where', cell: (r) => r.geo },
        { label: 'Status', cell: (r) => `${label(r.status)}${r.spent_cents ? `, spent ${usd(r.spent_cents)}` : ''}` }, { label: 'Asked by', cell: (r) => r.by },
        { label: '', cell: (r) => <span className="row">
          {r.status === 'requested' && !r.mine && <><Do tier="admin" name="social_paid_set" path={path} set={{ id: r.id, status: 'approved' }} submit="Approve" done="Approved." confirm={`This allows spending ${usd(r.budget_cents)} over ${r.days} days.`} /><Do tier="admin" name="social_paid_set" path={path} set={{ id: r.id, status: 'refused' }} submit="Refuse" done="Refused." /></>}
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
      <Table list={{ tools: false }} rows={r.posts} rowKey={(p) => p.id} empty="No published posts this month yet." cols={[{ label: 'Post', cell: (p) => (p.url ? <a href={p.url} rel="noopener noreferrer" target="_blank">{p.title}</a> : p.title) }, { label: 'Channel', cell: (p) => label(p.channel) },
        { label: 'Day', cell: (p) => when(p.at) }, { label: 'Sign-ups', cell: (p) => p.signups }, { label: 'First top-ups', cell: (p) => p.topups }]} /></section>
    <section className="panel"><h2>By channel</h2><Table list={{ tools: false }} rows={r.by_channel} rowKey={(c) => c.channel} empty="No published posts this month yet." cols={[{ label: 'Channel', cell: (c) => label(c.channel) }, { label: 'Posts', cell: (c) => c.posts },
      { label: 'Seen', cell: (c) => c.impressions }, { label: 'Engaged', cell: (c) => c.engagements }, { label: 'Sign-ups', cell: (c) => c.signups }, { label: 'Peak hour', cell: (c) => (c.best_hour === null ? '' : `${c.best_hour}:00`) }, { label: 'Leading format', cell: (c) => label(c.best_format ?? '') }]} /></section>
    <section className="panel"><h2>By pillar</h2><Table list={{ tools: false }} rows={r.by_pillar} rowKey={(p) => p.pillar} empty="No results yet." cols={[{ label: 'Pillar', cell: (p) => label(p.pillar) }, { label: 'Posts', cell: (p) => p.posts }, { label: 'Engaged', cell: (p) => p.engagements }, { label: 'Sign-ups', cell: (p) => p.signups }]} /></section>
    <section className="panel"><h2>Top 5 posts</h2><Table list={{ tools: false }} rows={r.top} rowKey={(t) => t.title + t.channel} empty="No results yet." cols={[{ label: 'Post', cell: (t) => (t.url ? <a href={t.url} rel="noopener noreferrer" target="_blank">{t.title}</a> : t.title) }, { label: 'Channel', cell: (t) => label(t.channel) }, { label: 'Engaged', cell: (t) => t.engagements }, { label: 'Sign-ups', cell: (t) => t.signups }]} />
      {r.drop.length > 0 && <p className="hint">What to drop: {r.drop.map((d) => `${d.title} (${label(d.channel)})`).join(', ')}.</p>}</section>
    {r.calendar && <section className="panel"><h2>Why next month&apos;s calendar looks this way</h2><p>{r.calendar.why}</p><p className="hint">Mix: {Object.entries(r.calendar.mix).map(([k, v]) => `${label(k)} ${v}%`).join(' · ')}</p></section>}
  </>);
}

/** What the automatic answers said: basic questions get a ready answer that says it is an AI reply. Everything else waits in the one inbox. */
async function AnswersView({ approver, base, desk }: { approver: boolean; base: string; /** a growth person has no inbox: what waits for a person is answered here */ desk: boolean }) {
  if (!approver) return <p className="empty">Comments and direct messages are answered by Admins and social approvers. Ask an Admin if you should be one.</p>;
  const [rows, open] = await Promise.all([read<Msg[]>('staff', 'social_inbox', { status: 'auto' }), desk ? read<Msg[]>('staff', 'social_inbox', { status: 'open' }) : []]), path = `${base}?view=answers`;
  return (<>
    <p className="hint">Basic questions about fees, getting a card, top-ups, rewards and whether we are official get a ready answer that says it is an AI reply. A message about a person&apos;s own balance, card or account is never answered by AI: it waits for a person{desk ? ', here below' : <> in <Link href="/staff/inbox?channel=social">the inbox</Link></>}.</p>
    {desk && <><h2>Waiting for a person</h2>{!open.length && <p className="empty">Nobody is waiting.</p>}{open.map((m) => <article key={m.id} className="panel"><h3>{m.author}</h3><p className="hint">{m.channel_name} · {m.kind === 'dm' ? 'direct message' : 'comment'} · {when(m.at)}</p><p className="bubble">{m.body}</p>
      <Do name="social_inbox_reply" path={path} set={{ id: m.id }} submit="Send reply" done="Sent." inline={false}><label className="label" htmlFor={`r-${m.id}`}>Reply</label><textarea className="input" id={`r-${m.id}`} name="body" required maxLength={1000} /></Do>
      <Do name="social_inbox_close" path={path} set={{ id: m.id }} submit="Close, no reply needed" done="Closed." /></article>)}<h2>Automatic answers</h2></>}
    {!rows.length && <p className="empty">No automatic answers yet.</p>}
    <Cards id="social-answers">{rows.map((m) => <article key={m.id} className="panel"><h2>{m.author}</h2><p className="hint">{m.channel_name} · {m.kind === 'dm' ? 'direct message' : 'comment'} · {when(m.at)}</p>
      <p className="bubble">{m.body}</p>{m.reply_text && <p className="bubble bubble--out">{m.reply_text}<small>AI reply{m.replied_at ? ` · ${when(m.replied_at)}` : ' · waiting to be sent'}{m.error ? ` · ${m.error}` : ''}</small></p>}</article>)}</Cards>
  </>);
}
