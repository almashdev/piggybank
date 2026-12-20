import { useState } from 'react';
import { Button, H1, Note, P, Screen } from '@almash/kit/native-app/ui';
import { door } from '../../session';
import { useNav } from '../../nav';
import { label, left, usd, when } from '../../staff';
import { Bubble, DoForm, Head, Page, Section, StaffList, Status, Tabs, Tap, Tiles } from './kit';
import { FileLink, MediaPicker } from './files';
import { ACTION_WORDS, SOCIAL_EMPTY, STATE_WORDS, channelName, dayName, formatName, monthName, planSummary, postActions, type SocialPlan } from '@almash/kit/social/model';

// The Social module for the team: the approval queue with each channel's exact preview, a new post, channels, the inbox of
// comments and messages, and the monthly results. Nothing is published without an approval record for the exact text (the
// database enforces it). Paid requests stay with Admins.
interface Finding { code: string; msg: string }
interface V { id: string; post: string; title: string; pillar: string; format: string; kind: string; channel: string; channel_name: string; caption: string; hashtags: string; alt_text: string | null;
  final_text: string; hash: string; chars: number; max: number; lint: { errors: Finding[]; warnings: Finding[] }; disclaimers: string[]; second_needed: boolean; status: string; at: string; media_brief: string | null;
  media: { type: 'image' | 'video'; bytes: number; secs: number | null } | null; signups: number; url: string | null; mine_approved: boolean;
  approvals: Array<{ by: string; decision: string; second: boolean; note: string | null; at: string; current: boolean }> }
interface Msg { id: string; channel: string; channel_name: string; kind: 'comment' | 'dm'; author: string; body: string; at: string; route: 'auto' | 'staff'; why: string; status: string; reply_text: string | null; auto: boolean;
  by: string | null; replied_at: string | null; due_at: string | null; mins_left: number | null; error: string | null }
interface Ch { id: string; name: string; handle: string | null; status: string; mode: string; audited: boolean; token_expires_at: string | null; quota_left: number | null; last_publish_at: string | null; last_error: string | null; spend_cents: number | null }
interface Report { month: string; published: number; signups: number; topups: number; posts: Array<{ id: string; title: string; channel: string; at: string; signups: number; topups: number; url: string | null }>;
  by_pillar: Array<{ pillar: string; posts: number; engagements: number; signups: number }>; by_channel: Array<{ channel: string; posts: number; impressions: number; engagements: number; signups: number; best_hour: number | null; best_format: string | null }>;
  top: Array<{ title: string; channel: string; engagements: number; signups: number; url: string | null }>; drop: Array<{ title: string; channel: string; engagements: number }>; x_spend_cents: number | null; cost_per_signup_cents: number | null;
  calendar: { month: string; why: string; mix: Record<string, number> } | null }
const PILLARS: Array<[string, string]> = [['product', 'Product and how-to'], ['rewards', 'Rewards and perks'], ['trust', 'Trust and transparency'], ['culture', 'Culture and the pig'], ['community', 'Community and referral']];
const CHANNELS: Array<[string, string]> = [['x', 'X'], ['telegram_channel', 'Telegram channel'], ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['threads', 'Threads'], ['tiktok', 'TikTok']];
const STATUSES: Array<[string, string]> = [['open', 'Waiting'], ['scheduled', 'Scheduled'], ['manual_task', 'Post by hand'], ['published', 'Published'], ['failed', 'Failed'], ['missed', 'Missed'], ['all', 'All']];
const VIEWS: Array<[string, string]> = [['queue', 'Approval queue'], ['plan', 'Monthly plan'], ['new', 'New post'], ['channels', 'Channels'], ['inbox', 'Inbox'], ['report', 'Results']];

export function StaffSocial({ view: first, id, msg, month }: { view?: string; status?: string; id?: string; msg?: string; month?: string }) {
  const [view, setView] = useState(VIEWS.some(([v]) => v === first) ? first! : 'queue');
  if (id) return <PostCard id={id} />;
  if (msg) return <MessageCard id={msg} />;
  const tabs = <Tabs value={view} options={VIEWS} onChange={setView} />;
  if (view === 'new') return <Screen><Head title="Social" purpose="The monthly calendar, approval per post and per channel, publishing to X, Telegram, Instagram, Facebook, Threads and TikTok, and results. Nothing posts without an approval of its exact text." />{tabs}<NewPost /></Screen>;
  if (view === 'report') return <Report tabs={tabs} />;
  if (view === 'plan') return <Plan tabs={tabs} first={month} />;
  if (view === 'channels') return <Channels tabs={tabs} />;
  if (view === 'inbox') return <Inbox tabs={tabs} />;
  return <Queue tabs={tabs} onNew={() => setView('new')} />;
}

function Queue({ tabs, onNew }: { tabs: React.ReactNode; onNew: () => void }) {
  const [status, setStatus] = useState('open');
  const { push } = useNav();
  return (
    <StaffList title="Social" purpose="The monthly calendar, approval per post and per channel. Nothing posts without an approval of its exact text." topics={['social']} deps={[status]}
      load={() => door.read<V[]>('staff', 'social_queue', { status })} empty={status === 'open' ? 'No posts waiting for approval.' : 'Nothing here.'}
      filter={{ value: status, options: STATUSES, onChange: setStatus }} actions={[{ id: 'new', label: 'New post' }]} onAction={(a) => { if (a === 'new') onNew(); }} extra={tabs}
      rows={(rows) => rows.map((v) => ({ id: v.id, title: `${v.channel_name} · ${when(v.at)} · ${label(v.status)}`, detail: `${v.title} · ${v.final_text}`, trailing: `${v.chars}/${v.max}`, onPress: () => push('StaffSocial', { id: v.id }) }))} />
  );
}

function PostCard({ id }: { id: string }) {
  return (
    <Page<V[]> load={() => door.read<V[]>('staff', 'social_queue', { status: 'all', id })} topics={['social']} empty={{ title: 'That post was not found.' }}>
      {(rows, reload) => {
        const v = rows.find((x) => x.id === id) ?? rows[0];
        if (!v) return <Note kind="bad">That post was not found.</Note>;
        const open = !['publishing', 'published'].includes(v.status);
        return (<>
          <H1>{`${v.channel_name} · ${when(v.at)}`}</H1>
          <Status s={v.status} />
          <P quiet>{`${v.title} · ${label(v.pillar)} · ${label(v.format)}${v.kind === 'paid' ? ' · paid' : ''}${v.second_needed ? ' · needs a second approval (owner or compliance)' : ''}`}</P>
          <Bubble out body={v.final_text} meta={`What ${v.channel_name} shows · ${v.chars} of ${v.max} characters`} />
          {v.disclaimers.map((d) => <Note key={d} kind="warn">{`Disclaimer: ${label(d)}`}</Note>)}
          {v.media_brief ? <P quiet>{`Media brief: ${v.media_brief}`}</P> : null}
          {v.format === 'image' || v.format === 'video' || v.media ? <Section title={v.format === 'video' ? 'Video' : v.format === 'image' ? 'Image' : 'Image or video'}>
            {v.media ? <><P quiet>{`${label(v.media.type)}, ${(v.media.bytes / 1048576).toFixed(1)} MB${v.media.secs ? `, ${v.media.secs} seconds` : ''}.`}</P><FileLink kind="social" id={v.post} title={v.media.type === 'video' ? 'Open or save the video' : 'View the image'} /></>
              : <Note kind="bad">{`No file yet. This post stays blocked until the ${v.format === 'video' ? 'video' : 'image'} is added.`}</Note>}
            {open ? <MediaPicker postId={v.post} hasFile={!!v.media} onDone={reload} /> : null}
          </Section> : null}
          {v.status === 'published' ? <P quiet>{`Sign-ups from this post: ${v.signups}`}</P> : null}
          {v.lint.errors.map((e, i) => <Note key={`e${i}`} kind="bad">{e.msg}</Note>)}
          {v.lint.warnings.map((w, i) => <P key={`w${i}`} quiet>{`Note: ${w.msg}`}</P>)}
          {v.approvals.map((a, i) => <P key={i} quiet>{`${a.by} ${a.decision === 'approve' ? (a.second ? 'gave the second approval' : 'approved') : `asked for changes: ${a.note ?? ''}`} ${when(a.at)}${a.current ? '' : ' (an earlier text)'}`}</P>)}
          {['draft', 'review', 'changes'].includes(v.status) ? <>
            {!v.mine_approved ? <Tap title={v.approvals.some((a) => a.current && a.decision === 'approve') ? 'Give the second approval' : 'Approve this text'} name="social_decide" set={{ id: v.id, hash: v.hash, decision: 'approve' }} done="Approved." kind="primary" confirm="You approve this exact text." onDone={reload} /> : null}
            <Section title="Ask for changes"><DoForm name="social_decide" set={{ id: v.id, decision: 'changes' }} fields={[{ name: 'note', label: 'What to change', required: true, min: 3, max: 400 }]} submit="Ask for changes" done="Sent back to the writer." onDone={reload} /></Section>
          </> : null}
          {open ? <Section title={`Edit${['approved', 'scheduled'].includes(v.status) ? ' (sends it back to review)' : ''}`} hint="Disclaimers are added for you and only the compliance role can remove one.">
            <DoForm name="social_edit" set={{ id: v.id, submit: true }} submit="Save and send for review" done="Saved." reset={false} onDone={reload}
              fields={[{ name: 'caption', label: 'Caption', kind: 'long', required: true, max: 5000, initial: v.caption }, { name: 'hashtags', label: 'Hashtags (comma separated, without #)', max: 300, initial: v.hashtags }, { name: 'alt_text', label: 'Alt text', max: 500, initial: v.alt_text ?? '' }]} /></Section> : null}
          {v.status === 'manual_task' ? <Section title="Post it by hand" hint="Download the media from the brief above. Copy the caption exactly as shown. Check the music rights. Switch on the promotional-content disclosure. Post it, then paste the link here.">
            <DoForm name="social_manual_done" set={{ id: v.id }} fields={[{ name: 'url', kind: 'url', label: 'Link of the live post', required: true, placeholder: 'https://' }]} submit="Mark as posted" done="Marked posted." onDone={reload} /></Section> : null}
          {v.url ? <P>{`Live post: ${v.url}`}</P> : null}
        </>);
      }}
    </Page>
  );
}

// The monthly plan from the shared kit (REQ-008): the same words and actions as the website. An approved post moves to
// the approval queue, where its exact text is approved before it is published; only a post by hand is marked posted here.
type PlanData = Omit<SocialPlan, 'rows'> & { rows: Array<SocialPlan['rows'][number] & { by_hand: boolean }> };
const PLAN_INTRO = 'On the 20th next month\'s posts are written for each channel. Edit, write again, approve or set aside each one. An approved post moves to the approval queue, where its exact text is approved before it goes out.';
function Plan({ tabs, first }: { tabs: React.ReactNode; first?: string }) {
  const [month, setMonth] = useState(first);
  return (
    <Page<PlanData> load={() => door.read<PlanData>('staff', 'social_plan', month ? { month } : {})} topics={['social']} deps={[month]}>
      {(plan, reload) => {
        const drafts = plan.rows.filter((r) => r.status === 'draft');
        return (<>
          <Head title="Social" purpose={PLAN_INTRO} />{tabs}
          <Section title={monthName(plan.month)} hint={planSummary(plan)}>
            <Tap title="Make next month's calendar" name="social_generate" done="Made. The posts wait for review below." onDone={reload} />
            {plan.months.length > 1 ? plan.months.map((m) => <Button key={m} title={monthName(m)} kind={m === plan.month ? 'primary' : 'quiet'} onPress={() => setMonth(m)} />) : null}
            {drafts.length > 1 ? <Tap kind="primary" title={`Approve all ${drafts.length} drafts`} name="social_plan_decide" set={{ id: drafts[0]!.id, do: 'approve_all' }} done="Approved." confirm="Approve every draft of this month?" onDone={reload} /> : null}
          </Section>
          {plan.rows.length ? null : <P quiet>{SOCIAL_EMPTY}</P>}
          {plan.rows.map((r) => {
            const acts = postActions(r.status).filter((a) => a !== 'posted' || r.by_hand);
            return (
              <Section key={r.id} title={`${dayName(r.day)} at ${r.time}, ${channelName(r.channel)}`} hint={`${formatName(r.format)}, ${r.pillar}, ${STATE_WORDS[r.status] ?? r.status}${r.by ? ` by ${r.by}` : ''}`}>
                {acts.includes('save') ? <DoForm name="social_plan_decide" set={{ id: r.id, do: 'save' }} fields={[{ name: 'caption', label: 'Caption', kind: 'long', required: true, min: 10, max: 2200, initial: r.caption }]} submit={ACTION_WORDS.save} kind="quiet" reset={false} onDone={reload} /> : <P>{r.caption}</P>}
                {acts.filter((a) => a === 'approve' || a === 'regenerate' || a === 'reject').map((a) => <Tap key={a} kind={a === 'approve' ? 'primary' : 'quiet'} title={ACTION_WORDS[a]} name="social_plan_decide" set={{ id: r.id, do: a }} done="Saved." onDone={reload} />)}
                {acts.includes('posted') ? <DoForm name="social_plan_decide" set={{ id: r.id, do: 'posted' }} fields={[{ name: 'url', kind: 'url', label: 'Link to the post', required: true, placeholder: 'https://' }]} submit={ACTION_WORDS.posted} done="Marked posted." onDone={reload} /> : null}
                {r.posted_url ? <P quiet>{`Live post: ${r.posted_url}`}</P> : null}
              </Section>);
          })}
        </>);
      }}
    </Page>
  );
}

function NewPost() {
  return (
    <Section title="New post" hint="A post outside the calendar. It goes to review on every channel you pick; each channel is approved on its own.">
      <DoForm name="social_post_new" submit="Send for review" done="Sent for review. Find it in the approval queue."
        fields={[{ name: 'pillar', label: 'Pillar', kind: 'select', options: PILLARS }, { name: 'kind', label: 'Organic or paid', kind: 'select', options: [['organic', 'Organic'], ['paid', 'Paid (a boost or ad request follows)']] },
          { name: 'format', label: 'Format', kind: 'select', options: [['text', 'Text'], ['image', 'Image or carousel'], ['video', 'Short video'], ['telegram', 'Telegram post or poll']] },
          { name: 'title', label: 'Title (for the team)', max: 120 }, { name: 'caption', label: 'Caption', kind: 'long', required: true, min: 10, max: 5000 },
          { name: 'link', label: 'Link (piggybank.cards only, optional)', kind: 'url', placeholder: 'https://piggybank.cards/fees' }, { name: 'media_brief', label: 'Media brief (optional)', max: 500 },
          { name: 'at', label: 'When (audience time zone, Toronto by default)', kind: 'datetime', required: true },
          ...CHANNELS.map(([v, l]) => ({ name: `ch_${v}`, label: l, kind: 'bool' as const }))]} />
    </Section>
  );
}

function Channels({ tabs }: { tabs: React.ReactNode }) {
  const [tick] = useState(0);
  return (
    <StaffList title="Social" purpose="Each channel's state, posting mode, last post and spend. Admins pause posting and change the mode." topics={['social']} deps={[tick]} extra={tabs}
      load={() => door.read<{ paused: string | null; channels: Ch[]; x_cap_usd: number }>('staff', 'social_channels')} empty="No channels."
      rows={(d) => [{ id: 'kill', title: 'Kill switch', detail: d.paused ? `Scheduled posts are ${d.paused}.` : 'Scheduled posts go out on time. A major outage on the status page pauses them by itself.' },
        ...d.channels.map((c) => ({ id: c.id, title: `${c.name}${c.handle ? ` (${c.handle})` : ''}`,
          detail: `${c.status === 'expired' ? 'Token expired: reconnect' : label(c.status)} · ${c.mode === 'manual' || !c.audited ? 'By hand' : 'Automatic'} · last post ${c.last_publish_at ? when(c.last_publish_at) : 'none yet'}${c.quota_left !== null ? ` · quota left ${c.quota_left}` : ''}${c.spend_cents ? ` · spend ${usd(c.spend_cents)}` : ''}${c.last_error ? ` · ${c.last_error}` : ''}` }))]} />
  );
}

function Inbox({ tabs }: { tabs: React.ReactNode }) {
  const [status, setStatus] = useState('open');
  const { push } = useNav();
  return (
    <StaffList title="Social" purpose="Comments and messages from every channel. Basic questions get a ready answer that says it is an AI reply. A message about a person's own balance, card or account is never answered by AI: it waits here for a person, with the time left to reply."
      topics={['social']} deps={[status]} extra={tabs} load={() => door.read<Msg[]>('staff', 'social_inbox', { status })} empty={status === 'open' ? 'No messages waiting for a reply.' : 'Nothing here.'}
      filter={{ value: status, options: [['open', 'Waiting for a person'], ['auto', 'Answered by AI'], ['all', 'All']], onChange: setStatus }}
      rows={(rows) => rows.map((m) => ({ id: m.id, title: `${m.channel_name} · ${m.kind === 'dm' ? 'Direct message' : 'Comment'} · ${m.author}`, detail: m.body,
        trailing: m.status === 'open' && m.mins_left !== null ? left(m.mins_left) : when(m.at), onPress: () => push('StaffSocial', { msg: m.id }) }))} />
  );
}

function MessageCard({ id }: { id: string }) {
  return (
    <Page<Msg[]> load={() => door.read<Msg[]>('staff', 'social_inbox', { status: 'all' })} topics={['social']}>
      {(rows, reload) => {
        const m = rows.find((x) => x.id === id);
        if (!m) return <Note kind="bad">That message was not found.</Note>;
        return (<>
          <H1>{`${m.channel_name} · ${m.kind === 'dm' ? 'Direct message' : 'Comment'} · ${m.author}`}</H1>
          <P quiet>{`${when(m.at)}${m.status === 'open' && m.mins_left !== null ? ` · Reply by ${when(m.due_at ?? m.at)}, ${left(m.mins_left)}` : ''}`}</P>
          <Bubble body={m.body} meta={m.author} />
          {m.status === 'open' ? <>
            <P quiet>{`Why it is here: ${m.why}`}</P>
            <Section title="Your reply"><DoForm name="social_inbox_reply" set={{ id: m.id }} fields={[{ name: 'body', label: 'Your reply', kind: 'long', required: true, max: 1000 }]} submit="Send the reply" done="Queued. It goes out within a few minutes." onDone={reload} /></Section>
            <Tap title="No reply needed" name="social_inbox_close" set={{ id: m.id }} done="Closed." onDone={reload} />
          </> : null}
          {m.reply_text ? <Bubble out body={m.reply_text} meta={`${m.auto ? 'AI reply' : `Reply by ${m.by ?? 'staff'}`}${m.replied_at ? `, sent ${when(m.replied_at)}` : ', waiting to be sent'}`} /> : null}
          {m.status === 'closed' && !m.reply_text ? <P quiet>{`Closed by ${m.by ?? 'staff'}, no reply needed.`}</P> : null}
          {m.error ? <P quiet>{`Last send problem: ${m.error}`}</P> : null}
        </>);
      }}
    </Page>
  );
}

function Report({ tabs }: { tabs: React.ReactNode }) {
  return (
    <Page<Report> load={() => door.read<Report>('staff', 'social_report')} topics={['social']}>
      {(r) => (<>
        <Head title="Social" purpose="Results for the month. Each post link carries its own tag. A sign-up counts for the post whose link the person first came from; a first top-up counts when that person tops up." />
        {tabs}
        <Tiles items={[{ k: 'Published this month', v: r.published }, { k: 'Sign-ups from posts', v: r.signups }, { k: 'First top-ups from posts', v: r.topups }, { k: 'X spend', v: usd(r.x_spend_cents ?? 0) }, { k: 'X cost per sign-up', v: r.cost_per_signup_cents === null ? 'none yet' : usd(r.cost_per_signup_cents) }]} />
        <Section title="Sign-ups per post">{r.posts.length ? r.posts.map((p) => <P key={p.id}>{`${p.title} (${label(p.channel)}) · ${when(p.at)} · ${p.signups} sign-ups · ${p.topups} first top-ups`}</P>) : <P quiet>No published posts this month yet.</P>}</Section>
        <Section title="By channel">{r.by_channel.length ? r.by_channel.map((c) => <P key={c.channel}>{`${label(c.channel)} · ${c.posts} posts · seen ${c.impressions} · engaged ${c.engagements} · ${c.signups} sign-ups${c.best_hour === null ? '' : ` · peak hour ${c.best_hour}:00`}${c.best_format ? ` · leading format ${label(c.best_format)}` : ''}`}</P>) : <P quiet>No published posts this month yet.</P>}</Section>
        <Section title="By pillar">{r.by_pillar.length ? r.by_pillar.map((p) => <P key={p.pillar}>{`${label(p.pillar)} · ${p.posts} posts · engaged ${p.engagements} · ${p.signups} sign-ups`}</P>) : <P quiet>No results yet.</P>}</Section>
        <Section title="Top 5 posts">{r.top.length ? r.top.map((t) => <P key={t.title + t.channel}>{`${t.title} (${label(t.channel)}) · engaged ${t.engagements} · ${t.signups} sign-ups`}</P>) : <P quiet>No results yet.</P>}
          {r.drop.length > 0 ? <P quiet>{`What to drop: ${r.drop.map((d) => `${d.title} (${label(d.channel)})`).join(', ')}.`}</P> : null}</Section>
        {r.calendar ? <Section title="Why next month's calendar looks this way"><P>{r.calendar.why}</P><P quiet>{`Mix: ${Object.entries(r.calendar.mix).map(([k, v]) => `${label(k)} ${v}%`).join(' · ')}`}</P></Section> : null}
      </>)}
    </Page>
  );
}
