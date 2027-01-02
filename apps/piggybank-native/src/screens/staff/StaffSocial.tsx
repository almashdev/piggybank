import { useState } from 'react';
import { Button, H1, H2, Note, P, Screen } from '../../ui/ui';
import { door } from '../../session';
import { useAuth } from '../../auth';
import { useLoad } from '../../load';
import { useNav } from '../../nav';
import { clip, dayAt, dayOf, weekOf } from '../../desk';
import { label, left, usd, when } from '../../staff';
import { Bubble, DoForm, Head, Page, ReplyForm, Section, StaffList, Status, Tabs, Tap, Tiles, useGo } from './kit';
import { FileLink, MediaPicker, MoreFiles } from './files';
import { ApproveMany, canApprove } from './ApproveMany';
import { PersonFold, useDesk, type From } from './desk';
import { ACTION_WORDS, SOCIAL_EMPTY, STATE_WORDS, channelName, dayName, formatName, monthName, planSummary, postActions, type SocialPlan } from '@almash/kit/social/model';

// The Social module for the team: the approval queue with each channel's exact preview, a new post, channels, what the automatic
// answers said, and the monthly results. Nothing is published without an approval record for the exact text (the
// database enforces it). Paid requests stay with Admins.
interface Finding { code: string; msg: string }
interface V { id: string; post: string; title: string; pillar: string; format: string; kind: string; channel: string; channel_name: string; caption: string; hashtags: string; alt_text: string | null;
  final_text: string; hash: string; chars: number; max: number; lint: { errors: Finding[]; warnings: Finding[] }; disclaimers: string[]; second_needed: boolean; status: string; at: string; media_brief: string | null;
  media: { type: 'image' | 'video'; bytes: number; secs: number | null } | null; signups: number; url: string | null; mine_approved: boolean; approve_why?: string | null; thread?: string[]; more?: Array<{ id: string; type: 'image' | 'video' }>;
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
const VIEWS: Array<[string, string]> = [['queue', 'Approval queue'], ['plan', 'Monthly plan'], ['new', 'New post'], ['channels', 'Channels'], ['answers', 'AI answers'], ['report', 'Results']];

const PURPOSE = 'The posting calendar. Nothing posts without an approval of its exact text.';
/** May this person approve posts and answer messages? The database decides; this only keeps buttons that would be refused off the screen. Null until it is known. */
function useApprover(): boolean | null {
  const { data } = useLoad(() => door.read<{ social?: boolean }>('staff', 'whoami'));
  return data ? data.social ?? false : null;
}

export function StaffSocial({ view: first, status, id, msg, month, week, from }: { view?: string; status?: string; id?: string; msg?: string; month?: string; week?: string; from?: From }) {
  const asked = first === 'inbox' ? 'answers' : first;   // the old address of the messages
  const [view, setView] = useState(VIEWS.some(([v]) => v === asked) ? asked! : 'queue');
  const approver = useApprover();
  if (id) return <PostCard id={id} approver={approver} />;
  if (msg) return <MessageCard id={msg} from={from} />;
  const tabs = <Tabs name="Social" value={view} options={VIEWS} onChange={setView} />;
  if (view === 'new') return <Screen><Head title="Social" purpose={PURPOSE} />{tabs}<NewPost /></Screen>;
  if (view === 'report') return <Report tabs={tabs} />;
  if (view === 'plan') return <Plan tabs={tabs} first={month} approver={approver} />;
  if (view === 'channels') return <Channels tabs={tabs} />;
  if (view === 'answers') return <Answers tabs={tabs} approver={approver} />;
  return <Queue tabs={tabs} approver={approver} status={status} week={week} onNew={() => setView('new')} />;
}

// One week at a time, as on the website, each day under its name.
function Queue({ tabs, approver, status: first, week: at0, onNew }: { tabs: React.ReactNode; approver: boolean | null; status?: string; week?: string; onNew: () => void }) {
  const [status, setStatus] = useState(STATUSES.some(([k]) => k === first) ? first! : 'open');
  const [week, setWeek] = useState(at0 ?? '');
  const [all, setAll] = useState<string[]>([]);
  const { push } = useNav();
  const [ready, setReady] = useState<V[]>([]), [picking, setPicking] = useState(false), [tick, setTick] = useState(0);
  const weekly = (xs: string[]) => { const w = [...new Set(xs)].sort(); return { w, at: w.includes(week) ? week : w[0] ?? '' }; };
  const { w, at } = weekly(all), i = w.indexOf(at);
  const here = ready.filter((v) => weekOf(v.at) === at);
  return (<>
    <ApproveMany open={picking} onClose={() => setPicking(false)} posts={here} onDone={() => setTick((n) => n + 1)} />
    <StaffList title="Social" purpose={PURPOSE} topics={['social']} deps={[status, tick]}
      load={async () => { const r = await door.read<V[]>('staff', 'social_queue', { status }); if (r.ok) setReady(r.data.filter(canApprove)); if (r.ok) setAll(r.data.map((v) => weekOf(v.at))); return r; }} empty={status === 'open' ? 'No posts waiting for approval.' : 'Nothing here.'}
      more={{ title: 'Status', value: status, options: STATUSES, onChange: setStatus }} actions={[{ id: 'new', label: 'New post' }, ...(approver && here.length ? [{ id: 'pick', label: 'Approve several' }] : [])]} onAction={(a) => { if (a === 'new') onNew(); else if (a === 'pick') setPicking(true); }}
      extra={<>{tabs}
        {approver === false ? <P quiet>You can read and edit the queue. Admins and social approvers approve the posts.</P> : null}
        {at ? <><H2>{`Week of ${dayOf(at)}`}</H2><P quiet>{`${all.filter((x) => x === at).length} of ${all.length} posts`}</P></> : null}
        {i > 0 ? <Button title="Earlier week" kind="quiet" onPress={() => setWeek(w[i - 1]!)} /> : null}{i >= 0 && i < w.length - 1 ? <Button title="Later week" kind="quiet" onPress={() => setWeek(w[i + 1]!)} /> : null}</>}
      rows={(rows) => { const here = weekly(rows.map((v) => weekOf(v.at))).at; return rows.filter((v) => weekOf(v.at) === here).sort((a, b) => a.at.localeCompare(b.at)).map((v) => ({ id: v.id, group: dayOf(dayAt(v.at), true), title: `${v.channel_name} · ${when(v.at)}`,
        detail: `${v.title} · ${clip(v.final_text.replace(/\s+/g, ' '), 120)}${v.second_needed ? '\nNeeds two approvals' : ''}${v.lint.errors.length && !['publishing', 'published'].includes(v.status) ? '\nFix first' : ''}`, lines: 5, trailing: label(v.status), onPress: () => push('StaffSocial', { id: v.id }) })); }} />
  </>);
}

function PostCard({ id, approver }: { id: string; approver: boolean | null }) {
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
          {v.thread?.map((t, i) => <Bubble key={`t${i}`} out body={t} meta={`Post ${i + 2} of ${v.thread!.length + 1}`} />)}
          {v.disclaimers.map((d) => <Note key={d} kind="warn">{`Disclaimer: ${label(d)}`}</Note>)}
          {v.media_brief ? <P quiet>{`Media brief: ${v.media_brief}`}</P> : null}
          {v.format === 'image' || v.format === 'video' || v.media ? <Section title={v.format === 'video' ? 'Video' : v.format === 'image' ? 'Image' : 'Image or video'}>
            {v.media ? <><P quiet>{`${label(v.media.type)}, ${(v.media.bytes / 1048576).toFixed(1)} MB${v.media.secs ? `, ${v.media.secs} seconds` : ''}.`}</P><FileLink kind="social" id={v.post} title={v.media.type === 'video' ? 'Open or save the video' : 'View the image'} /></>
              : ['publishing', 'published'].includes(v.status) ? <P quiet>No file was kept with this post.</P> : <Note kind="bad">{`No file yet. This post stays blocked until the ${v.format === 'video' ? 'video' : 'image'} is added.`}</Note>}
            {open ? <MediaPicker postId={v.post} hasFile={!!v.media} onDone={reload} /> : null}
            {v.media ? <MoreFiles postId={v.post} title={v.title} files={v.more ?? []} open={open} onDone={reload} /> : null}
          </Section> : null}
          {v.status === 'published' ? <P quiet>{`Sign-ups from this post: ${v.signups}`}</P> : null}
          {['publishing', 'published'].includes(v.status) ? null : v.lint.errors.map((e, i) => <Note key={`e${i}`} kind="bad">{e.msg}</Note>)}
          {v.lint.warnings.map((w, i) => <P key={`w${i}`} quiet>{`Note: ${w.msg}`}</P>)}
          {v.approvals.map((a, i) => <P key={i} quiet>{`${a.by} ${a.decision === 'approve' ? (a.second ? 'gave the second approval' : 'approved') : `asked for changes: ${a.note ?? ''}`} ${when(a.at)}${a.current ? '' : ' (an earlier text)'}`}</P>)}
          {approver === false && ['draft', 'review', 'changes'].includes(v.status) ? <P quiet>Waiting for an Admin or a social approver.</P> : null}
          {approver && ['draft', 'review', 'changes'].includes(v.status) ? <>
            {!v.mine_approved && v.approve_why ? <P quiet>{v.approve_why}</P> : null}
            {!v.mine_approved && !v.approve_why ? <Tap title={v.approvals.some((a) => a.current && a.decision === 'approve') ? 'Give the second approval' : 'Approve this text'} name="social_decide" set={{ id: v.id, hash: v.hash, decision: 'approve' }} done="Approved." kind="primary" confirm="You approve this exact text." onDone={reload} /> : null}
            <Section title="Ask for changes"><DoForm name="social_decide" set={{ id: v.id, decision: 'changes' }} fields={[{ name: 'note', label: 'What to change', required: true, min: 3, max: 400 }]} submit="Ask for changes" done="Sent back to the writer." onDone={reload} /></Section>
          </> : null}
          {open ? <Section title={`Edit${['approved', 'scheduled'].includes(v.status) ? ' (sends it back to review)' : ''}`} hint="Disclaimers are added for you and only the compliance role can remove one.">
            <DoForm name="social_edit" set={{ id: v.id, submit: true }} submit="Save and send for review" done="Saved." reset={false} onDone={reload}
              fields={[{ name: 'caption', label: 'Caption', kind: 'long', required: true, max: 5000, initial: v.caption },
                ...(['x', 'threads'].includes(v.channel) && v.thread ? [{ name: 'thread', label: 'The rest of the thread (put --- on its own line between posts, empty for one post)', kind: 'long' as const, max: 6000, initial: v.thread.join('\n---\n') }] : []), { name: 'hashtags', label: 'Hashtags (comma separated, without #)', max: 300, initial: v.hashtags }, { name: 'alt_text', label: 'Alt text', max: 500, initial: v.alt_text ?? '' }]} /></Section> : null}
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
type PlanData = Omit<SocialPlan, 'rows'> & { next_made: boolean; rows: Array<SocialPlan['rows'][number] & { by_hand: boolean }> };
const PLAN_INTRO = 'On the 20th next month\'s posts are written for each channel. Edit, write again, approve or set aside each one. An approved post moves to the approval queue, where its exact text is approved before it goes out.';
function Plan({ tabs, first, approver }: { tabs: React.ReactNode; first?: string; approver: boolean | null }) {
  const [month, setMonth] = useState(first);
  return (
    <Page<PlanData> load={() => door.read<PlanData>('staff', 'social_plan', month ? { month } : {})} topics={['social']} deps={[month]}>
      {(plan, reload) => {
        const drafts = plan.rows.filter((r) => r.status === 'draft');
        return (<>
          <Head title="Social" purpose={PLAN_INTRO} />{tabs}
          {approver === false ? <P quiet>You can read the plan here. Admins and social approvers approve, edit and set posts aside.</P> : null}
          <Section title={monthName(plan.month)} hint={planSummary(plan)}>
            {!approver ? null : plan.next_made ? <P quiet>The calendar of next month is made.</P> : <Tap title="Make next month's calendar" name="social_generate" done="Made. The posts wait for review below." onDone={reload} />}
            {plan.months.length > 1 ? plan.months.map((m) => <Button key={m} title={monthName(m)} kind={m === plan.month ? 'primary' : 'quiet'} onPress={() => setMonth(m)} />) : null}
            {approver && drafts.length > 1 ? <Tap kind="primary" title={`Approve all ${drafts.length} drafts`} name="social_plan_decide" set={{ id: drafts[0]!.id, do: 'approve_all' }} done="Approved." confirm="Approve every draft of this month?" onDone={reload} /> : null}
          </Section>
          {plan.rows.length ? null : <P quiet>{SOCIAL_EMPTY}</P>}
          {plan.rows.map((r) => {
            const acts = approver ? postActions(r.status).filter((a) => a !== 'posted' || r.by_hand) : [];
            return (
              <Section key={r.id} title={`${dayName(r.day)} at ${r.time}, ${channelName(r.channel === 'telegram' ? 'Telegram' : r.channel)}`} hint={`${formatName(r.format)}, ${r.pillar}, ${STATE_WORDS[r.status] ?? r.status}${r.by ? ` by ${r.by}` : ''}`}>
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
      <DoForm name="social_post_new" submit="Send for review" done="Sent for review. It is in the approval queue, in the week you chose."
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
    <StaffList title="Social" purpose="Each channel's state, posting mode, last post and spend. TikTok posts become tasks to post by hand until its audit passes." topics={['social']} deps={[tick]} extra={tabs}
      load={() => door.read<{ paused: string | null; channels: Ch[]; x_cap_usd: number }>('staff', 'social_channels')} empty="No channels."
      rows={(d) => [{ id: 'kill', title: 'Kill switch', lines: 6, detail: `${d.paused ? `Scheduled posts are ${d.paused}.` : 'Scheduled posts go out on time. A major outage on the status page pauses them by itself.'} Admins pause and resume posting (also /a_social_pause in the bot). X spend this month is checked against the ${usd(d.x_cap_usd * 100)} cap alert.` },
        ...d.channels.map((c) => ({ id: c.id, title: `${c.name}${c.handle ? ` (${c.handle})` : ''}`,
          detail: `${c.status === 'expired' ? 'Token expired: reconnect' : label(c.status)} · ${c.mode === 'manual' || !c.audited ? 'By hand' : 'Automatic'} · last post ${c.last_publish_at ? when(c.last_publish_at) : 'none yet'}${c.quota_left !== null ? ` · quota left ${c.quota_left}` : ''}${c.spend_cents ? ` · spend ${usd(c.spend_cents)}` : ''}${c.last_error ? ` · ${c.last_error}` : ''}` }))]} />
  );
}

// What the automatic answers said. What waits for a person is in the one inbox; a growth person has none, so it stands here.
function Answers({ tabs, approver }: { tabs: React.ReactNode; approver: boolean | null }) {
  const { push } = useNav();
  const go = useGo();
  const { staff } = useAuth();
  const desk = staff?.role === 'growth';
  if (!approver) return <Screen><Head title="Social" purpose={PURPOSE} />{tabs}{approver === null ? null : <P quiet>Comments and direct messages are answered by Admins and social approvers. Ask an Admin if you should be one.</P>}</Screen>;
  return (
    <StaffList title="Social" purpose={`Basic questions about fees, getting a card, top-ups, rewards and whether we are official get a ready answer that says it is an AI reply. A message about a person's own balance, card or account is never answered by AI: it waits for a person${desk ? ', here below' : ' in the inbox'}.`}
      topics={['social']} deps={[desk]} extra={<>{tabs}{desk ? null : <Button title="Open the inbox" kind="quiet" onPress={() => go('/staff/inbox?channel=social')} />}</>} empty={desk ? 'Nobody is waiting, and no automatic answers yet.' : 'No automatic answers yet.'}
      load={async () => { const [auto, open] = await Promise.all([door.read<Msg[]>('staff', 'social_inbox', { status: 'auto' }), desk ? door.read<Msg[]>('staff', 'social_inbox', { status: 'open' }) : null]); return auto.ok && open?.ok ? { ok: true as const, data: [...open.data, ...auto.data] } : auto; }}
      rows={(rows) => rows.map((m) => ({ id: m.id, group: desk ? (m.status === 'open' ? 'Waiting for a person' : 'Automatic answers') : undefined, title: m.author, detail: `${m.channel_name} · ${m.kind === 'dm' ? 'direct message' : 'comment'}\n${clip(m.body, 140)}`,
        trailing: m.status === 'open' && m.mins_left !== null ? left(m.mins_left) : when(m.at), onPress: () => push('StaffSocial', { msg: m.id }) }))} />
  );
}

function MessageCard({ id, from }: { id: string; from?: From }) {
  const desk = useDesk('social', id, from), { staff } = useAuth();
  return (
    <Page<Msg[]> load={() => door.read<Msg[]>('staff', 'social_inbox', { status: 'all' })} topics={['social']}>
      {(rows, reload) => {
        const m = rows.find((x) => x.id === id);
        if (!m) return <Note kind="bad">That message was not found.</Note>;
        return (<>
          <H1>{m.author}</H1>
          <P quiet>{`${m.channel_name}, ${m.kind === 'dm' ? 'direct message' : 'comment'} · ${when(m.at)}${m.status === 'open' && m.mins_left !== null ? ` · Reply by ${when(m.due_at ?? m.at)}, ${left(m.mins_left)}` : ''}`}</P>
          {staff?.role === 'growth' ? null : <PersonFold p={desk.person} at={desk.at} onDone={desk.reload} />}
          <Bubble body={m.body} meta={m.author} />
          {m.status === 'open' ? <>
            <P quiet>{`Why it is here: ${m.why}`}</P>
            <Section title="Reply"><ReplyForm who={desk.person?.lead?.name} name="social_inbox_reply" set={{ id: m.id }} fields={[{ name: 'body', label: 'Reply', kind: 'long', required: true, max: 1000 }]} submit="Send reply" done="Sent. It goes out within a few minutes." onDone={reload} next={desk.next} /></Section>
            <Tap title="Close, no reply needed" name="social_inbox_close" set={{ id: m.id }} done="Closed." onDone={reload} />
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
