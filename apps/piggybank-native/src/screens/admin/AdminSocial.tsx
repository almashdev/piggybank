import { useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { Image } from 'react-native';
import { Button, Note, P, Row } from '../../ui/ui';
import { adminApi } from '../../admin-api';
import { label, usd, when, type FieldDef } from '../../admin-form';
import { Act, Form, Page, Section, Status, Tiles, rd, type Block } from './kit';
import { pickMedia } from './files';
import { ACTION_WORDS, SOCIAL_EMPTY, STATE_WORDS, channelName, dayName, formatName, monthName, planSummary, postActions, type SocialPlan } from '@almash/kit/social/model';

// Social (Admin): the approval queue with each channel's exact preview, a new post with its picture or video, channels and the
// kill switch, the inbox of comments and messages, results and paid requests. Nothing posts without an approval of its exact text.
interface Finding { code: string; msg: string }
interface V { id: string; post: string; title: string; pillar: string; format: string; kind: string; channel_name: string; caption: string; hashtags: string; alt_text: string | null; final_text: string; hash: string; chars: number; max: number;
  lint: { errors: Finding[]; warnings: Finding[] }; disclaimers: string[]; second_needed: boolean; status: string; at: string; media_brief: string | null; media: { type: 'image' | 'video'; bytes: number; secs: number | null } | null; signups: number; url: string | null; mine_approved: boolean;
  approvals: Array<{ by: string; decision: string; second: boolean; note: string | null; at: string; current: boolean }> }
interface Msg { id: string; channel_name: string; kind: 'comment' | 'dm'; author: string; body: string; at: string; why: string; status: string; reply_text: string | null; auto: boolean; by: string | null; replied_at: string | null; due_at: string | null; mins_left: number | null; error: string | null }
interface Ch { id: string; name: string; handle: string | null; status: string; mode: string; audited: boolean; last_publish_at: string | null; quota_left: number | null; last_error: string | null; spend_cents: number | null }
interface Paid { id: string; channel: string; title: string; budget_cents: number; days: number; geo: string; status: string; spent_cents: number; by: string; mine: boolean }
interface Report { published: number; signups: number; topups: number; posts: Array<{ id: string; title: string; channel: string; at: string; signups: number; topups: number; url: string | null }>; by_channel: Array<{ channel: string; posts: number; impressions: number; engagements: number; signups: number }>;
  by_pillar: Array<{ pillar: string; posts: number; engagements: number; signups: number }>; top: Array<{ title: string; channel: string; engagements: number; signups: number }>; drop: Array<{ title: string; channel: string }>; x_spend_cents: number | null; cost_per_signup_cents: number | null; calendar: { why: string; mix: Record<string, number> } | null }
interface Rules { image_mb: number; video_mb: number; video_secs: number }
const PILLARS: Array<[string, string]> = [['product', 'Product and how-to'], ['rewards', 'Rewards and perks'], ['trust', 'Trust and transparency'], ['culture', 'Culture and the pig'], ['community', 'Community and referral']];
const CHANNELS: Array<[string, string]> = [['x', 'X'], ['telegram_channel', 'Telegram channel'], ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['threads', 'Threads'], ['tiktok', 'TikTok']];
const STATUSES: Array<[string, string]> = [['open', 'Waiting'], ['scheduled', 'Scheduled'], ['manual_task', 'Post by hand'], ['published', 'Published'], ['failed', 'Failed'], ['missed', 'Missed'], ['all', 'All']];
const VIEWS: Array<[string, string]> = [['queue', 'Approval queue'], ['plan', 'Monthly plan'], ['channels', 'Channels'], ['inbox', 'Inbox'], ['report', 'Results'], ['paid', 'Paid requests']];
const left = (m: number) => (m < 0 ? `overdue by ${Math.abs(m) >= 60 ? `${Math.floor(Math.abs(m) / 60)} h ${Math.abs(m) % 60} min` : `${Math.abs(m)} min`}` : m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min left` : `${m} min left`);
type Fl = { title: string; options: Array<[string, string]>; value: string; onChange: (v: string) => void };
const head = (hint: string): Block => ({ id: 'intro', node: <Section title="Social" hint={hint} /> });
const PURPOSE = 'The monthly calendar, approval per post and per channel, publishing to X, Telegram, Instagram, Facebook, Threads and TikTok, paid requests and results. Nothing posts without an approval of its exact text.';

export function AdminSocial() {
  const [view, setView] = useState('queue'), [status, setStatus] = useState('open'), [inbox, setInbox] = useState('open');
  const filter: Fl = { title: 'View', options: VIEWS, value: view, onChange: setView };
  const sub = (title: string, options: Array<[string, string]>, value: string, onChange: (v: string) => void): Fl => ({ title, options, value, onChange });
  if (view === 'plan') return <Plan views={filter} />;
  if (view === 'channels') return <Channels filter={filter} />;
  if (view === 'inbox') return <Inbox filter={sub('Messages', [['open', 'Waiting for a person'], ['auto', 'Answered by AI'], ['all', 'All']], inbox, setInbox)} views={filter} />;
  if (view === 'report') return <ReportView filter={filter} />;
  if (view === 'paid') return <PaidView filter={filter} />;
  return <Queue filter={sub('Status', STATUSES, status, setStatus)} views={filter} status={status} />;
}

/** Choose a file for a post: the camera or the library, then send it to the server, which reads the type from the bytes. */
function Media({ v, rules, reload }: { v: V; rules: Rules; reload: () => void }) {
  const kinds: Array<'images' | 'videos'> = v.format === 'image' ? ['images'] : v.format === 'video' ? ['videos'] : ['images', 'videos'];
  const send = (source: 'library' | 'camera') => async () => {
    try { const b = await pickMedia(source, kinds); if (!b) return { ok: false as const, error: 'No file chosen.', code: 'bad_request' as const }; return adminApi.post('/admin/social/media', { id: v.post, b64: b }); }
    catch (e) { return { ok: false as const, error: (e as Error).message, code: 'refused' as const }; }
  };
  const [uri, setUri] = useState<string | null>(null);
  return <>
    <P quiet>{v.format === 'image' ? `JPEG or PNG, up to ${rules.image_mb} MB` : v.format === 'video' ? `MP4, up to ${rules.video_mb} MB and ${rules.video_secs} seconds` : `JPEG or PNG up to ${rules.image_mb} MB, or MP4 up to ${rules.video_mb} MB and ${rules.video_secs} seconds`}</P>
    {v.media ? <>
      <P>{`${label(v.media.type)}, ${(v.media.bytes / 1048576).toFixed(1)} MB${v.media.secs ? `, ${v.media.secs} seconds` : ''}`}</P>
      {v.media.type === 'image' ? (uri ? <Image accessibilityLabel={v.alt_text ?? `Image for ${v.title}`} source={{ uri }} style={{ width: '100%', aspectRatio: 1, borderRadius: 12 }} /> : <Act title="Show the picture" call={() => adminApi.post<{ uri: string | null }>('/admin/social/media-view', { id: v.post })} done="Loaded." onDone={(d) => setUri((d as { uri: string | null }).uri)} />) : null}</> : <Note kind="bad">{`No file yet. This post stays blocked until the ${v.format === 'video' ? 'video' : 'image'} is added.`}</Note>}
    {['publishing', 'published'].includes(v.status) ? null : <>
      <Act title={v.media ? 'Replace the file from the library' : 'Add a file from the library'} call={send('library')} done="Added. It is checked again before it can be approved." onDone={reload} />
      <Act title="Take a picture" call={send('camera')} done="Added. It is checked again before it can be approved." onDone={reload} />
      {v.media ? <Act title="Remove the file" call={() => adminApi.post('/admin/social/media-clear', { id: v.post })} done="File removed." confirm="Remove the file from this post?" onDone={reload} /> : null}</>}
  </>;
}

// The monthly plan from the shared kit (REQ-008): the same words and actions as the website. An approved post moves to
// the approval queue, where its exact text is approved before it is published; only a post by hand is marked posted here.
type PlanData = Omit<SocialPlan, 'rows'> & { rows: Array<SocialPlan['rows'][number] & { by_hand: boolean }> };
const PLAN_INTRO = 'On the 20th next month\'s posts are written for each channel. Edit, write again, approve or set aside each one. An approved post moves to the approval queue, where its exact text is approved before it goes out.';
function Plan({ views }: { views: Fl }) {
  const [month, setMonth] = useState<string | undefined>();
  return <Page filter={views} deps={[month]} load={() => rd<PlanData>('social_plan', month ? { month } : {}, 'staff')} blocks={(plan, reload) => {
    const drafts = plan.rows.filter((r) => r.status === 'draft');
    return [
      head(PLAN_INTRO),
      { id: 'month', node: <Section title={monthName(plan.month)} hint={planSummary(plan)}>
        <Act title="Make next month's calendar" tier="staff" name="social_generate" done="Made. The posts wait for review below." onDone={reload} />
        {plan.months.length > 1 ? plan.months.map((m) => <Button key={m} title={monthName(m)} kind={m === plan.month ? 'primary' : 'quiet'} onPress={() => setMonth(m)} />) : null}
        {drafts.length > 1 ? <Act kind="primary" title={`Approve all ${drafts.length} drafts`} tier="staff" name="social_plan_decide" p={{ id: drafts[0]!.id, do: 'approve_all' }} done="Approved." confirm="Approve every draft of this month?" onDone={reload} /> : null}
      </Section> },
      ...(plan.rows.length ? [] : [{ id: 'empty', node: <P quiet>{SOCIAL_EMPTY}</P> }]),
      ...plan.rows.map((r) => {
        const acts = postActions(r.status).filter((a) => a !== 'posted' || r.by_hand);
        return { id: r.id, find: `${r.channel} ${r.pillar} ${r.caption}`, node: (
          <Section title={`${dayName(r.day)} at ${r.time}, ${channelName(r.channel)}`} hint={`${formatName(r.format)}, ${r.pillar}, ${STATE_WORDS[r.status] ?? r.status}${r.by ? ` by ${r.by}` : ''}`}>
            {acts.includes('save') ? <Form fields={[{ key: 'caption', label: 'Caption', kind: 'long', required: true, init: r.caption }]} tier="staff" name="social_plan_decide" set={{ id: r.id, do: 'save' }} submit={ACTION_WORDS.save} reset={false} onDone={reload} /> : <P>{r.caption}</P>}
            {acts.filter((a) => a === 'approve' || a === 'regenerate' || a === 'reject').map((a) => <Act key={a} kind={a === 'approve' ? 'primary' : 'quiet'} title={ACTION_WORDS[a]} tier="staff" name="social_plan_decide" p={{ id: r.id, do: a }} onDone={reload} />)}
            {acts.includes('posted') ? <Form fields={[{ key: 'url', label: 'Link to the post', kind: 'url', required: true }]} tier="staff" name="social_plan_decide" set={{ id: r.id, do: 'posted' }} submit={ACTION_WORDS.posted} done="Marked posted." onDone={reload} /> : null}
            {r.posted_url ? <Button title={`See the ${channelName(r.channel)} post`} kind="quiet" onPress={() => Linking.openURL(r.posted_url!)} /> : null}
          </Section>) };
      })];
  }} />;
}

function Queue({ filter, views, status }: { filter: Fl; views: Fl; status: string }) {
  const newPost: FieldDef[] = [{ key: 'pillar', label: 'Pillar', kind: 'select', options: PILLARS, init: 'product' }, { key: 'kind', label: 'Organic or paid', kind: 'select', options: [['organic', 'Organic'], ['paid', 'Paid (a boost or ad request follows)']], init: 'organic' },
    { key: 'format', label: 'Format', kind: 'select', options: [['text', 'Text'], ['image', 'Image or carousel'], ['video', 'Short video'], ['telegram', 'Telegram post or poll']], init: 'text' }, { key: 'title', label: 'Title (for the team)' },
    { key: 'caption', label: 'Caption', kind: 'long', required: true }, { key: 'link', label: 'Link (piggybank.cards only, optional)', kind: 'url' }, { key: 'media_brief', label: 'Media brief (optional)' },
    { key: 'at', label: 'When (audience time zone, Toronto by default)', kind: 'datetime', required: true },
    ...CHANNELS.map(([k, l]): FieldDef => ({ key: `ch_${k}`, label: l, kind: 'check', as: 'b', init: 'false' }))];
  return <Page filter={views} deps={[status]} load={async () => { const [q, r] = await Promise.all([rd<V[]>('social_queue', { status }, 'staff'), rd<Rules>('social_media_rules', {}, 'staff')]); if (!q.ok) return q; if (!r.ok) return r; return { ok: true as const, data: { q: q.data, r: r.data } }; }}
    empty={{ title: status === 'open' ? 'No posts waiting for approval.' : 'Nothing here.' }}
    create={{ title: 'New post', render: (close) => <><P quiet>A post outside the calendar. It goes to review on every channel you pick; each channel is approved on its own.</P><Form fields={newPost} tier="staff" name="social_post_new" submit="Send for review" done="Sent for review. Find it in the approval queue." onDone={close} /></> }}
    blocks={({ q, r }, reload) => [
      head(PURPOSE),
      { id: 'status', node: <Section title="Show"><>{STATUSES.map(([k, l]) => <Button key={k} title={l} kind={k === status ? 'primary' : 'quiet'} onPress={() => filter.onChange(k)} />)}</></Section> },
      ...q.map((v) => ({ id: v.id, find: `${v.title} ${v.channel_name} ${v.final_text}`, node: (
        <Section title={`${v.channel_name}, ${when(v.at)}, ${label(v.status)}`} hint={`${v.title}, ${label(v.pillar)}, ${label(v.format)}${v.kind === 'paid' ? ', paid' : ''}${v.second_needed ? ', needs a second approval (owner or compliance)' : ''}`}>
          <P>{v.final_text}</P>
          <P quiet>{`${v.chars} of ${v.max} characters${v.disclaimers.length ? `. Disclaimers: ${v.disclaimers.map(label).join(', ')}` : ''}`}</P>
          {v.media_brief ? <P quiet>{`Media brief: ${v.media_brief}`}</P> : null}
          {v.format === 'image' || v.format === 'video' || v.media ? <Media v={v} rules={r} reload={reload} /> : null}
          {v.status === 'published' ? <P quiet>{`Sign-ups from this post: ${v.signups}`}</P> : null}
          {v.lint.errors.map((e, i) => <Note key={`e${i}`} kind="bad">{e.msg}</Note>)}{v.lint.warnings.map((w, i) => <P key={`w${i}`} quiet>{`Note: ${w.msg}`}</P>)}
          {v.approvals.map((a, i) => <P key={i} quiet>{`${a.by} ${a.decision === 'approve' ? (a.second ? 'gave the second approval' : 'approved') : `asked for changes: ${a.note ?? ''}`} ${when(a.at)}${a.current ? '' : ' (an earlier text)'}`}</P>)}
          {['draft', 'review', 'changes'].includes(v.status) ? <>
            {!v.mine_approved ? <Act kind="primary" title={v.approvals.some((a) => a.current && a.decision === 'approve') ? 'Give the second approval' : 'Approve this text'} tier="staff" name="social_decide" p={{ id: v.id, hash: v.hash, decision: 'approve' }} done="Approved." confirm="Approve this exact text?" onDone={reload} /> : null}
            <Form fields={[{ key: 'note', label: 'What to change', required: true }]} tier="staff" name="social_decide" set={{ id: v.id, decision: 'changes' }} submit="Ask for changes" done="Sent back to the writer." onDone={reload} /></> : null}
          {['publishing', 'published'].includes(v.status) ? null : <Form fields={[{ key: 'caption', label: 'Caption', kind: 'long', required: true, init: v.caption }, { key: 'hashtags', label: 'Hashtags (comma separated, without #)', init: v.hashtags }, { key: 'alt_text', label: 'Alt text', init: v.alt_text ?? '' }]}
            tier="staff" name="social_edit" set={{ id: v.id, submit: true }} submit={`Save and send for review${['approved', 'scheduled'].includes(v.status) ? ' (sends it back to review)' : ''}`} done="Saved." reset={false} onDone={reload} />}
          {v.status === 'manual_task' ? <>
            <P>Post it by hand: download the media from the brief, copy the caption exactly as shown, check the music rights, switch on the promotional-content disclosure, post it, then paste the link here.</P>
            <Form fields={[{ key: 'url', label: 'Link of the live post', kind: 'url', required: true }]} tier="staff" name="social_manual_done" set={{ id: v.id }} submit="Mark as posted" done="Marked posted." onDone={reload} /></> : null}
          {v.url ? <Button title="Open the live post" kind="quiet" onPress={() => Linking.openURL(v.url!)} /> : null}
        </Section>) }))]} />;
}

function Channels({ filter }: { filter: Fl }) {
  return <Page filter={filter} load={() => rd<{ paused: string | null; channels: Ch[]; x_cap_usd: number }>('social_channels', {}, 'staff')} empty={{ title: 'No channels.' }} blocks={(d, reload) => [
    head(PURPOSE),
    { id: 'kill', node: <Section title="Kill switch" hint={d.paused ? `Scheduled posts are ${d.paused}.` : 'Scheduled posts go out on time. A major outage on the status page pauses them by itself.'}>
      <Act title={d.paused ? 'Resume scheduled posts' : 'Pause all scheduled posts'} name="social_pause" p={{ paused: !d.paused }} done="Saved." confirm={d.paused ? undefined : 'Pause every scheduled post?'} onDone={reload} /></Section> },
    { id: 'note', node: <P quiet>{`Tokens live in the server's secrets. X spend this month is checked against the ${usd(d.x_cap_usd * 100)} cap alert. TikTok posts become tasks to post by hand until its audit passes.`}</P> },
    ...d.channels.map((c) => ({ id: c.id, find: c.name, node: (
      <Section title={`${c.name}${c.handle ? ` (${c.handle})` : ''}`} hint={`${c.mode === 'manual' || !c.audited ? 'By hand' : 'Automatic'}. Last post ${c.last_publish_at ? when(c.last_publish_at) : 'none yet'}${c.quota_left !== null ? `. Quota left ${c.quota_left}` : ''}${c.spend_cents ? `. Spend ${usd(c.spend_cents)}` : ''}${c.last_error ? `. Last error: ${c.last_error}` : ''}`}>
        <Status s={c.status === 'expired' ? 'expired' : c.status} />{c.status === 'expired' ? <P quiet>Token expired: reconnect.</P> : null}
        <Act title={c.mode === 'api' ? 'Post by hand' : 'Post automatically'} name="social_channel_set" p={{ id: c.id, mode: c.mode === 'api' ? 'manual' : 'api', ...(c.id === 'tiktok' ? { audited: !c.audited } : {}) }} done="Saved." onDone={reload} /></Section>) }))]} />;
}

function Inbox({ filter, views }: { filter: Fl; views: Fl }) {
  return <Page filter={views} deps={[filter.value]} load={() => rd<Msg[]>('social_inbox', { status: filter.value }, 'staff')} empty={{ title: filter.value === 'open' ? 'No messages waiting for a reply.' : 'Nothing here.' }}
    intro={<Row title={`Messages: ${filter.options.find(([k]) => k === filter.value)?.[1]}`} detail="Tap to switch." onPress={() => filter.onChange(filter.value === 'open' ? 'auto' : filter.value === 'auto' ? 'all' : 'open')} />}
    blocks={(rows, reload) => [
      head('Basic questions about fees, getting a card, top-ups, rewards and whether we are official get a ready answer that says it is an AI reply. A message about a person\'s own balance, card or account is never answered by AI: it waits here for a person, with the time left to reply.'),
      ...rows.map((m) => ({ id: m.id, find: `${m.author} ${m.body}`, node: (
        <Section title={`${m.channel_name}, ${m.kind === 'dm' ? 'Direct message' : 'Comment'}, ${m.author}`} hint={`${when(m.at)}${m.status === 'open' && m.mins_left !== null ? `, reply by ${when(m.due_at ?? m.at)}, ${left(m.mins_left)}` : ''}`}>
          <P>{m.body}</P>
          {m.status === 'open' ? <><P quiet>{`Why it is here: ${m.why}`}</P>
            <Form fields={[{ key: 'body', label: 'Your reply', kind: 'long', required: true }]} tier="staff" name="social_inbox_reply" set={{ id: m.id }} submit="Send the reply" done="Queued. It goes out within a few minutes." onDone={reload} />
            <Act title="No reply needed" tier="staff" name="social_inbox_close" p={{ id: m.id }} done="Closed." onDone={reload} /></> : null}
          {m.reply_text ? <P quiet>{`${m.auto ? 'AI reply' : `Reply by ${m.by ?? 'staff'}`}${m.replied_at ? `, sent ${when(m.replied_at)}` : ', waiting to be sent'}: ${m.reply_text}`}</P> : null}
          {m.status === 'closed' && !m.reply_text ? <P quiet>{`Closed by ${m.by ?? 'staff'}, no reply needed.`}</P> : null}
          {m.error ? <P quiet>{`Last send problem: ${m.error}`}</P> : null}
        </Section>) }))]} />;
}

function ReportView({ filter }: { filter: Fl }) {
  return <Page filter={filter} load={() => rd<Report>('social_report', {}, 'staff')} blocks={(r) => [
    head(PURPOSE),
    { id: 'tiles', node: <Tiles items={[{ k: 'Published this month', v: r.published }, { k: 'Sign-ups from posts', v: r.signups }, { k: 'First top-ups from posts', v: r.topups }, { k: 'X spend', v: usd(r.x_spend_cents ?? 0) }, { k: 'X cost per sign-up', v: r.cost_per_signup_cents === null ? 'none yet' : usd(r.cost_per_signup_cents) }]} /> },
    { id: 'p-h', node: <Section title="Sign-ups per post" hint="Each post link carries its own tag. A sign-up counts for the post whose link the person first came from; a first top-up counts when that person tops up." /> },
    ...r.posts.map((p) => ({ id: `p-${p.id}`, find: p.title, node: <Row title={p.title} detail={`${label(p.channel)}, ${when(p.at)}, ${p.topups} first top-ups`} trailing={`${p.signups} sign-ups`} onPress={p.url ? () => Linking.openURL(p.url!) : undefined} /> })),
    ...r.by_channel.map((c) => ({ id: `c-${c.channel}`, find: c.channel, node: <Row title={label(c.channel)} detail={`${c.posts} posts, seen ${c.impressions}, engaged ${c.engagements}`} trailing={`${c.signups} sign-ups`} /> })),
    ...r.by_pillar.map((p) => ({ id: `pl-${p.pillar}`, find: p.pillar, node: <Row title={label(p.pillar)} detail={`${p.posts} posts, engaged ${p.engagements}`} trailing={`${p.signups} sign-ups`} /> })),
    ...r.top.map((t) => ({ id: `t-${t.title}${t.channel}`, find: t.title, node: <Row title={`Top: ${t.title}`} detail={`${label(t.channel)}, engaged ${t.engagements}`} trailing={`${t.signups} sign-ups`} /> })),
    ...(r.drop.length ? [{ id: 'drop', node: <P quiet>{`What to drop: ${r.drop.map((d) => `${d.title} (${label(d.channel)})`).join(', ')}.`}</P> }] : []),
    ...(r.calendar ? [{ id: 'cal', node: <Section title="Why next month's calendar looks this way" hint={`${r.calendar.why}\nMix: ${Object.entries(r.calendar.mix).map(([k, v]) => `${label(k)} ${v}%`).join(', ')}`} /> }] : [])]} />;
}

function PaidView({ filter }: { filter: Fl }) {
  const [posts, setPosts] = useState<Array<[string, string]>>([]);
  useEffect(() => { void Promise.all(['scheduled', 'published'].map((status) => rd<V[]>('social_queue', { status }, 'staff'))).then((all) => setPosts(all.flatMap((r) => (r.ok ? r.data : [])).filter((v) => v.channel_name !== 'Telegram channel').map((v) => [v.id, `${when(v.at)}, ${v.channel_name}: ${v.title}`]))); }, []);
  const ask: FieldDef[] = [{ key: 'variant', label: 'Approved post', kind: 'select', options: posts, required: true }, { key: 'kind', label: 'Kind', kind: 'select', options: [['boost', 'Boost'], ['ad', 'Ad'], ['influencer', 'Paid partnership']], init: 'boost' },
    { key: 'budget_usd', label: 'Budget (USD)', kind: 'digits', as: 'n', required: true }, { key: 'days', label: 'Days', kind: 'digits', as: 'n', init: '7' }, { key: 'geo', label: 'Countries (two-letter codes, comma separated)', required: true, init: 'US,CA' }];
  return <Page filter={filter} load={() => rd<Paid[]>('social_paid')} empty={{ title: 'No paid requests yet.' }}
    create={{ title: 'Request a boost or an ad', render: (close) => <><P quiet>Paid posts are records for the team: a second Admin approves, a person runs it in the platform and records the spend. Never the UK, EU or Australia; Meta waits for its written permission.</P><Form fields={ask} name="social_paid_new" submit="Request" done="Requested. A second Admin decides." onDone={close} /></> }}
    blocks={(rows, reload) => [
      head(PURPOSE),
      ...rows.map((r) => ({ id: r.id, find: `${r.title} ${r.channel}`, node: (
        <Section title={`${r.title} (${r.channel})`} hint={`${usd(r.budget_cents)} over ${r.days} days, ${r.geo}, ${label(r.status)}${r.spent_cents ? `, spent ${usd(r.spent_cents)}` : ''}, asked by ${r.by}`}>
          {r.status === 'requested' && !r.mine ? <><Act kind="primary" title="Approve" name="social_paid_set" p={{ id: r.id, status: 'approved' }} done="Approved." confirm="Approve this paid request?" onDone={reload} /><Act title="Refuse" name="social_paid_set" p={{ id: r.id, status: 'refused' }} done="Refused." onDone={reload} /></> : null}
          {r.status === 'approved' ? <Act title="It is running" name="social_paid_set" p={{ id: r.id, status: 'running' }} done="Saved." onDone={reload} /> : null}
          {r.status === 'running' ? <Form fields={[{ key: 'spent_usd', label: 'Spent (USD)', kind: 'digits', required: true }]} name="social_paid_set" set={{ id: r.id, status: 'done' }} submit="Done" done="Saved." onDone={reload} /> : null}
        </Section>) }))]} />;
}
