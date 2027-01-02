import { stop } from '@almash/kit/time';
import { useState, type ReactNode } from 'react';
import { Badge, Button, H2, Note, P } from '../../ui/ui';
import { door } from '../../session';
import { useAuth } from '../../auth';
import { CopyLine } from '../account/parts';
import { dueDay, label, torontoStamp, when } from '../../staff';
import { siteBase } from './api';
import { GreetingWho, type GreetingPlaces } from './GreetingWho';
import { GrowthCampaigns } from './GrowthCampaigns';
import { openLink } from './links';
import { Choice, DoForm, Fold, Head, Page, Section, Tabs, Tap, Tiles, useGo, type FormField } from './kit';

// The growth desk, for the growth role and Admins: the same views, names and door writes as the site's page. The database refuses anybody else.
type Opt = Array<[string, string]>;
type Kind = 'ok' | 'bad' | 'warn' | 'accent';
type At = { view: string; status?: string; days?: string };
const VIEWS: Opt = [['week', 'This week'], ['links', 'Backlinks and listings'], ['campaigns', 'Holiday campaigns'], ['greetings', 'Holiday greetings'], ['profile', 'Business profile'], ['chatgpt', 'ChatGPT profile'], ['ai', 'AI answers'], ['community', 'Community posts'], ['channels', 'Sign-ups by channel'], ['search', 'Search Console']];
const known = (list: Opt, v: string | undefined, or: string) => (list.some(([k]) => k === v) ? v! : or);
const load = <T,>(view: string, p: Record<string, unknown> = {}) => () => door.read<T>('staff', 'growth', { view, ...p });
const TOPICS = ['growth'];
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-CA')} ${n === 1 ? one : many}`;
const money = (cents: number, cur: string) => `${(cents / 100).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`;
const Lines = ({ children, none }: { children: string[]; none: string }) => (children.length ? <>{children.map((l, i) => <P key={i}>{l}</P>)}</> : <P quiet>{none}</P>);

export function StaffGrowth({ view, status, days }: { view?: string; status?: string; days?: string }) {
  const [at, setAt] = useState<At>({ view: known(VIEWS, view, 'week'), status, days });
  const { staff } = useAuth();
  const go = useGo();
  const admin = staff?.role === 'admin' || staff?.role === 'super_admin';
  // a job of the week points at a view of this desk: change the view in place, open anything else
  const open = (url: string) => {
    const m = /^\/staff\/growth(?:\?(.*))?$/.exec(url);
    if (!m) return go(url);
    const q = new URLSearchParams(m[1] ?? '');
    setAt({ view: known(VIEWS, q.get('view') ?? undefined, 'week'), status: q.get('status') ?? undefined, days: q.get('days') ?? undefined });
  };
  const top = <><Head title="Growth desk" purpose="The jobs of the week, links, holiday emails and where sign-ups come from." /><Choice label="Show" value={at.view} options={VIEWS} onChange={(v) => setAt({ view: v })} /></>;
  switch (at.view) {
    case 'links': return <Links key="links" top={top} first={at.status} />;
    case 'campaigns': return <GrowthCampaigns key="campaigns" top={top} admin={admin} />;
    case 'greetings': return <Greetings key="greetings" top={top} />;
    case 'profile': return <Profile key="profile" top={top} kind="business" />;
    case 'chatgpt': return <Profile key="chatgpt" top={top} kind="chatgpt" />;
    case 'ai': return <Ai key="ai" top={top} />;
    case 'community': return <Community key="community" top={top} admin={admin} />;
    case 'channels': return <Channels key="channels" top={top} first={at.days} />;
    case 'search': return <Search key="search" top={top} admin={admin} />;
    default: return <Week key="week" top={top} open={open} />;
  }
}

interface WeekD { week: string; jobs: Array<{ id: string; week: string; title: string; url: string | null; note: string | null; done_at: string | null; done_by: string | null }>; counts: { live: number; lost: number; waiting: number; drafts: number; signups: number }; profile_last: string | null; ai_last: string | null }
function Week({ top, open }: { top: ReactNode; open: (url: string) => void }) {
  const G = '/staff/growth?view=';
  return (
    <Page<WeekD> load={load<WeekD>('week')} topics={TOPICS}>
      {(d, reload) => {
        const left = d.jobs.filter((j) => !j.done_at).length;
        return (<>{top}
          <Tiles items={[{ k: 'Sign-ups in 7 days', v: d.counts.signups, onPress: () => open(`${G}channels&days=7`) }, { k: 'Live links', v: d.counts.live, onPress: () => open(`${G}links&status=live`) }, { k: 'Lost links', v: d.counts.lost, warn: d.counts.lost > 0, onPress: () => open(`${G}links&status=lost`) },
            { k: 'Posts to approve', v: d.counts.waiting, onPress: () => open(`${G}community`) }, { k: 'Holiday drafts', v: d.counts.drafts, onPress: () => open(`${G}campaigns`) }]} />
          <H2>{`Jobs of the week of ${dueDay(d.week)}`}</H2>
          <P quiet>{`${left ? `${left} to do.` : 'All done.'} The usual jobs come back every Monday. Business profile last checked ${d.profile_last ? dueDay(d.profile_last) : 'never'}, AI answers ${d.ai_last ? dueDay(d.ai_last) : 'never'}.`}</P>
          <Fold title="Add a job">{(close) => <DoForm name="growth_job_save" submit="Add the job" done="Added." onDone={() => { close(); reload(); }} fields={[{ name: 'title', label: 'What to do', required: true, min: 3, max: 200 }, { name: 'note', label: 'Note (optional)', max: 500 }]} />}</Fold>
          {d.jobs.length ? d.jobs.map((j) => (
            <Section key={j.id} title={j.title} hint={j.note ?? undefined}>
              {j.done_at ? <P quiet>{`Done ${when(j.done_at)}${j.done_by ? ` by ${j.done_by}` : ''}`}</P> : j.week !== d.week ? <Badge kind="warn">From an earlier week</Badge> : null}
              {j.url && !j.done_at ? <Button title="Open" kind="quiet" onPress={() => open(j.url!)} /> : null}
              <Tap key={String(!!j.done_at)} title={j.done_at ? 'Not done yet' : 'Mark as done'} kind={j.done_at ? 'quiet' : 'primary'} name="growth_job_done" set={{ id: j.id, done: !j.done_at }} onDone={reload} />
            </Section>)) : <P quiet>No jobs yet. The list of the week is made within 15 minutes.</P>}
        </>);
      }}
    </Page>
  );
}

interface LinkRow { id: string; kind: string; site: string; address: string | null; live_url: string | null; status: string; owner_id: string | null; owner: string | null; cost_cents: number; currency: string; notes: string | null; check_state: string | null; checked_at: string | null; check_note: string | null }
interface LinksD { staff: Array<{ id: string; name: string }>; spent: Record<string, number>; rows: LinkRow[] }
const LS: Opt = [['all', 'All'], ['idea', 'To do'], ['asked', 'Asked'], ['live', 'Live'], ['lost', 'Lost'], ['declined', 'Declined']];
const LT: Record<string, Kind> = { live: 'ok', lost: 'bad', asked: 'accent' };
const CT: Record<string, [Kind, string]> = { ok: ['ok', 'Link found'], no_link: ['bad', 'No link on the page'], gone: ['bad', 'Page is gone'], error: ['warn', 'No answer'], refused: ['warn', 'Address not allowed'] };
const linkFields = (staff: LinksD['staff'], l?: LinkRow): FormField[] => [
  { name: 'site', label: 'Site', required: true, min: 2, max: 120, initial: l?.site }, { name: 'kind', label: 'Kind', kind: 'select', options: [['backlink', 'Backlink'], ['listing', 'Listing'], ['mention', 'Mention']], initial: l?.kind },
  { name: 'status', label: 'Status', kind: 'select', options: LS.slice(1), initial: l?.status }, { name: 'address', label: 'Where to ask or sign up (optional)', kind: 'url', placeholder: 'https://', max: 500, initial: l?.address ?? '' },
  { name: 'live_url', label: 'Page with our link (needed when live)', kind: 'url', placeholder: 'https://', max: 500, initial: l?.live_url ?? '' },
  { name: 'owner_id', label: 'Owner', kind: 'select', options: [['', 'Nobody yet'], ...staff.map((s): [string, string] => [s.id, s.name])], initial: l?.owner_id ?? '' },
  { name: 'cost', label: 'Cost (0 when free)', kind: 'decimal', initial: l ? (l.cost_cents / 100).toFixed(2) : '0' }, { name: 'currency', label: 'Currency', min: 3, max: 3, initial: l?.currency ?? 'CAD' }, { name: 'notes', label: 'Notes', kind: 'long', max: 1000, initial: l?.notes ?? '' }];
function Links({ top, first }: { top: ReactNode; first?: string }) {
  const [status, setStatus] = useState(known(LS, first, 'all'));
  return (
    <Page<LinksD> load={load<LinksD>('links', { status })} topics={TOPICS} deps={[status]}>
      {(d, reload) => (<>{top}
        <Tabs name="Status" value={status} options={LS} onChange={setStatus} />
        <P quiet>{`The site looks at every live link once a week and says when it is gone. Spent so far: ${Object.entries(d.spent).map(([c, n]) => money(n, c)).join(', ') || 'nothing'}.`}</P>
        <Fold title="Add a site">{(close) => <DoForm name="growth_link_save" fields={linkFields(d.staff)} submit="Add the site" done="Added." onDone={() => { close(); reload(); }} />}</Fold>
        {d.rows.length ? null : <P quiet>{status === 'all' ? 'No sites yet. Add the first directory, article or listing above.' : 'No sites with this status.'}</P>}
        {d.rows.map((l) => {
          const check: [Kind, string] = l.check_state ? CT[l.check_state] ?? ['accent', l.check_state] : ['accent', 'Check waiting'];
          return (
            <Section key={l.id} title={l.site} hint={`${label(l.kind)} · Owner: ${l.owner ?? 'nobody yet'} · Cost: ${l.cost_cents ? money(l.cost_cents, l.currency) : 'free'}`}>
              <Badge kind={LT[l.status] ?? 'accent'}>{LS.find(([v]) => v === l.status)?.[1] ?? l.status}</Badge>
              {l.notes ? <P>{l.notes}</P> : null}
              {l.address ? <Button title="Where to ask" kind="quiet" onPress={() => openLink(l.address)} /> : null}
              {l.live_url ? <>
                <Badge kind={check[0]}>{check[1]}</Badge>
                <P quiet>{l.checked_at ? `${l.check_note ? `${l.check_note} ` : ''}Checked ${stop(when(l.checked_at))}` : 'The first check runs within the hour.'}</P>
                <Button title="Page with our link" kind="quiet" onPress={() => openLink(l.live_url)} />
                <Tap title="Check again" name="growth_link_recheck" set={{ id: l.id }} done="It is checked within the hour." onDone={reload} /></> : null}
              <Fold title="Edit">{(close) => <DoForm name="growth_link_save" set={{ id: l.id }} fields={linkFields(d.staff, l)} submit="Save" reset={false} onDone={() => { close(); reload(); }} />}</Fold>
            </Section>);
        })}
      </>)}
    </Page>
  );
}

interface GreetD extends GreetingPlaces { off: string | null; waiting: number | null; settings: { enabled: boolean; points: number }; rows: Array<{ code: string; name: string; greeting: string; message: string; solemn: boolean; enabled: boolean; next_on: string | null; last: { people: number; queued: number } | null }> }
/** Read only here, as on the site: an Admin changes the greetings under Campaigns. */
function Greetings({ top }: { top: ReactNode }) {
  return (
    <Page<GreetD> load={() => door.read<GreetD>('staff', 'growth_greetings')}>
      {(d) => (<>{top}
        <Section title="Holiday greetings" hint={d.settings.points ? `The gift: ${d.settings.points} points.` : 'Words only, no gift.'}>
          <Badge kind={d.settings.enabled ? 'ok' : 'warn'}>{d.settings.enabled ? 'On' : 'Off'}</Badge>
          {d.settings.enabled && d.off ? <Note kind="bad">{`Nothing goes out: ${d.off}.`}</Note> : null}
          {d.waiting !== null ? <P quiet>{`A change to ${d.waiting} points waits for a second Admin.`}</P> : null}</Section>
        <GreetingWho d={d} />
        {d.rows.map((r) => <Section key={r.code} title={r.name} hint={`${r.next_on ? dueDay(r.next_on) : 'No date'} · ${!r.enabled ? 'Off' : r.last ? `Last: ${r.last.queued} of ${plural(r.last.people, 'person', 'people')}` : 'Not sent yet'}`}><P>{`${r.greeting}${r.solemn ? ', words only' : ''}`}</P></Section>)}
      </>)}
    </Page>
  );
}

interface ProfileRow { id: string; on_day: string; result: string; checks: Record<string, boolean>; url: string | null; note: string | null; by: string | null }
const CHECKS: Record<'business' | 'chatgpt', Opt> = {
  business: [['name', 'Name and category are right'], ['hours', 'Contact details and hours are right'], ['links', 'The website and bot links open'], ['photos', 'Pictures are ours and current'], ['reviews', 'New reviews are answered'], ['posts', 'A new post is up this week']],
  chatgpt: [['name', 'The name and picture are right'], ['description', 'The description matches the site'], ['links', 'The links open'], ['answers', 'Answers about fees match the fees page']]
};
const RESULT: Record<string, [Kind, string]> = { ok: ['ok', 'All fine'], changed: ['accent', 'Changed'], problem: ['bad', 'Problem'] };
function Profile({ top, kind }: { top: ReactNode; kind: 'business' | 'chatgpt' }) {
  const mine = kind === 'business';
  return (
    <Page<{ rows: ProfileRow[] }> load={load<{ rows: ProfileRow[] }>(mine ? 'profile' : 'chatgpt')} topics={TOPICS}>
      {({ rows }, reload) => (<>{top}
        <Section title={mine ? 'Check the business profile' : 'Log a look at the ChatGPT profile'} hint={mine ? 'Once a week: open the profile, tick what is right and write down what changed. The desk reminds you when a week has none.' : 'Our entry in ChatGPT, such as a custom GPT or its description of us. Write down each change so the next person knows what is live.'}>
          <DoForm name="growth_profile_save" set={{ profile: kind }} submit="Save this check" onDone={reload} fields={[...CHECKS[kind].map(([k, l]) => ({ name: `c_${k}`, label: l, kind: 'bool' as const })),
            { name: 'result', label: 'Result', kind: 'select', options: [['ok', 'All fine'], ['changed', 'I changed something'], ['problem', 'There is a problem']] }, { name: 'url', label: 'Link of the profile (optional)', kind: 'url', placeholder: 'https://', max: 500 }, { name: 'note', label: 'What changed or what is wrong', kind: 'long', max: 1000 }]} /></Section>
        <H2>Log</H2>
        {rows.length ? rows.map((r) => (
          <Section key={r.id} title={dueDay(r.on_day)} hint={`${Object.values(r.checks).filter(Boolean).length} of ${CHECKS[kind].length} right${r.by ? ` · by ${r.by}` : ''}`}>
            <Badge kind={RESULT[r.result]?.[0] ?? 'accent'}>{RESULT[r.result]?.[1] ?? r.result}</Badge>
            {r.note ? <P>{r.note}</P> : null}{r.url ? <Button title="Open the profile" kind="quiet" onPress={() => openLink(r.url)} /> : null}
          </Section>)) : <P quiet>No checks yet.</P>}
      </>)}
    </Page>
  );
}

interface AiD { questions: Array<{ id: string; question: string; active: boolean; latest: Array<{ engine: string; appears: boolean; place: number | null }> }>; rows: Array<{ id: string; question: string; engine: string; on_day: string; appears: boolean; place: number | null; cited_url: string | null; note: string | null; by: string | null }> }
const ENGINES = ['ChatGPT', 'Gemini', 'Claude', 'Perplexity', 'Copilot', 'Google AI answers', 'Other'];
const named = (x: { appears: boolean; place: number | null }) => (x.appears ? (x.place ? `named, place ${x.place}` : 'named') : 'not named');
function Ai({ top }: { top: ReactNode }) {
  return (
    <Page<AiD> load={load<AiD>('ai')} topics={TOPICS}>
      {(d, reload) => {
        const on = d.questions.filter((q) => q.active), latest = on.flatMap((q) => q.latest);
        return (<>{top}
          <Tiles items={[{ k: 'Questions we ask', v: on.length }, { k: 'Latest answers that name us', v: latest.length ? `${latest.filter((x) => x.appears).length} of ${latest.length}` : 'none yet' }]} />
          <Section title="Log an answer" hint="Ask the question in the assistant, in a new chat, then write down whether we are named and in which place.">
            {on.length ? <DoForm key={on.map((q) => q.id).join()} name="growth_ai_save" submit="Save the answer" onDone={reload} fields={[
              { name: 'question_id', label: 'Question', kind: 'select', required: true, options: on.map((q) => [q.id, q.question]) }, { name: 'engine', label: 'Asked in', kind: 'select', options: ENGINES.map((e) => [e, e]) },
              { name: 'on_day', label: 'Day', kind: 'date', required: true, initial: torontoStamp(Date.now()).slice(0, 10) }, { name: 'appears', label: 'Are we named', kind: 'select', options: [['no', 'No'], ['yes', 'Yes']] },
              { name: 'place', label: 'Place in the list (optional)', kind: 'number', max: 2 }, { name: 'cited_url', label: 'Page it cites (optional)', kind: 'url', placeholder: 'https://', max: 500 }, { name: 'note', label: 'Note', max: 1000 }]} /> : <P quiet>Add a question first.</P>}</Section>
          <H2>Questions</H2>
          <Fold title="Add a question">{(close) => <DoForm name="growth_question_save" submit="Add the question" done="Added." onDone={() => { close(); reload(); }} fields={[{ name: 'question', label: 'Question, in the words a person would use', required: true, min: 8, max: 200 }]} />}</Fold>
          {d.questions.length ? d.questions.map((q) => (
            <Section key={q.id} title={q.question} hint={q.latest.length ? `${q.latest.map((x) => `${x.engine}: ${named(x)}`).join('. ')}.` : 'Not asked yet.'}>
              <Tap key={String(q.active)} title={q.active ? 'Stop asking' : 'Ask again'} name="growth_question_save" set={{ id: q.id, active: !q.active }} onDone={reload} /></Section>)) : <P quiet>No questions yet.</P>}
          <H2>Answers over time</H2>
          {d.rows.length ? d.rows.map((r) => (
            <Section key={r.id} title={r.question} hint={`${dueDay(r.on_day)} · ${r.engine}${r.by ? ` · by ${r.by}` : ''}`}>
              <Badge kind={r.appears ? 'ok' : 'warn'}>{label(named(r))}</Badge>{r.note ? <P>{r.note}</P> : null}{r.cited_url ? <Button title="Open the page it cites" kind="quiet" onPress={() => openLink(r.cited_url)} /> : null}
            </Section>)) : <P quiet>No answers logged yet.</P>}
        </>);
      }}
    </Page>
  );
}

interface PostRow { id: string; place: string; community: string; title: string; body: string; plan_on: string | null; status: string; decision_note: string | null; live_url: string | null; by: string | null; decider: string | null }
const PS: Record<string, [Kind, string]> = { waiting: ['warn', 'Waiting for approval'], approved: ['ok', 'Approved'], changes: ['warn', 'Changes asked'], posted: ['ok', 'Posted'], dropped: ['accent', 'Dropped'] };
const postFields = (p?: PostRow): FormField[] => [
  { name: 'place', label: 'Where', kind: 'select', options: [['reddit', 'Reddit'], ['forum', 'Forum'], ['group', 'Group'], ['other', 'Somewhere else']], initial: p?.place }, { name: 'community', label: 'Community, such as r/ and its name', required: true, min: 2, max: 120, initial: p?.community },
  { name: 'plan_on', label: 'Day to post', kind: 'date', initial: p?.plan_on?.slice(0, 10) ?? '' }, { name: 'title', label: 'Title', required: true, min: 5, max: 300, initial: p?.title }, { name: 'body', label: 'Text', kind: 'long', required: true, min: 20, max: 8000, initial: p?.body },
  { name: 'rules_read', label: 'I read the rules of this community, and the post says that we work for PiggyBank.', kind: 'bool' }];
function Community({ top, admin }: { top: ReactNode; admin: boolean }) {
  return (
    <Page<{ rows: PostRow[] }> load={load<{ rows: PostRow[] }>('community')} topics={TOPICS}>
      {({ rows }, reload) => (<>{top}
        <Section title="Plan a post" hint="For Reddit, forums and groups. An Admin approves the exact text, then a person posts it by hand from our own account. We always say who we are, and one answer that helps is worth more than five adverts.">
          <Fold title="Write a post">{(close) => <DoForm name="growth_post_save" fields={postFields()} submit="Send for approval" done="Sent for approval." onDone={() => { close(); reload(); }} />}</Fold></Section>
        {rows.length ? null : <P quiet>No posts planned yet.</P>}
        {rows.map((p) => (
          <Section key={p.id} title={p.title} hint={`${label(p.place)}: ${p.community} · ${p.plan_on ? `planned for ${dueDay(p.plan_on)}` : 'no day set'} · by ${p.by ?? 'a former member'}${p.decider ? ` · decided by ${p.decider}` : ''}`}>
            <Badge kind={PS[p.status]?.[0] ?? 'accent'}>{PS[p.status]?.[1] ?? p.status}</Badge>
            <P>{p.body}</P>
            {p.decision_note ? <P quiet>{`Note from the approver: ${p.decision_note}`}</P> : null}
            {p.live_url ? <Button title="Open the live post" kind="quiet" onPress={() => openLink(p.live_url)} /> : null}
            {admin && p.status === 'waiting' ? <>
              <Tap tier="admin" kind="primary" title="Approve this text" name="growth_post_decide" set={{ id: p.id, to: 'approved' }} done="Approved." onDone={reload} />
              <Fold title="Ask for changes">{(close) => <DoForm tier="admin" name="growth_post_decide" set={{ id: p.id, to: 'changes' }} fields={[{ name: 'note', label: 'What to change', required: true, min: 3, max: 500 }]} submit="Ask for changes" done="Sent back." onDone={() => { close(); reload(); }} />}</Fold></> : null}
            {p.status === 'approved' ? <Fold title="Mark as posted">{(close) => <DoForm name="growth_post_posted" set={{ id: p.id }} fields={[{ name: 'url', label: 'Link of the live post', kind: 'url', required: true, placeholder: 'https://' }]} submit="Mark as posted" onDone={() => { close(); reload(); }} />}</Fold> : null}
            {['waiting', 'changes', 'approved'].includes(p.status) ? <>
              <Fold title="Edit (it goes back for approval)">{(close) => <DoForm name="growth_post_save" set={{ id: p.id }} fields={postFields(p)} submit="Save and send for approval" done="Sent for approval." reset={false} onDone={() => { close(); reload(); }} />}</Fold>
              <Tap title="Drop it" name="growth_post_posted" set={{ id: p.id, drop: true }} done="Dropped." onDone={reload} /></> : null}
          </Section>))}
      </>)}
    </Page>
  );
}

interface ChD { bot: string | null; rows: Array<{ label: string; clicks: number; visitors: number; leads: number; tg_signups: number; email_signups: number; topped_up: number }>; channels: Array<{ code: string; name: string; landing: string; utm_source: string | null; active: boolean }> }
const DAYS: Opt = [['7', '7 days'], ['30', '30 days'], ['90', '90 days'], ['all', 'All time']];
function Channels({ top, first }: { top: ReactNode; first?: string }) {
  const [days, setDays] = useState(known(DAYS, first, '30'));
  return (
    <Page<ChD> load={load<ChD>('channels', { days })} topics={TOPICS} deps={[days]}>
      {(d, reload) => {
        const sum = d.rows.reduce((n, r) => n + r.tg_signups + r.email_signups, 0);
        return (<>{top}
          <Tabs name="Time" value={days} options={DAYS} onChange={setDays} />
          <P>{sum ? `${plural(sum, 'sign-up')} in this time, by where they came from.` : 'No sign-ups in this time yet.'}</P>
          {d.rows.length ? d.rows.map((r) => <Section key={r.label} title={r.label} hint={`${plural(r.clicks, 'link click')} · ${plural(r.visitors, 'visitor')} · ${plural(r.leads, 'lead')}`}>
            <P>{`Sign-ups: ${r.tg_signups} in Telegram, ${r.email_signups} by email. Topped up: ${r.topped_up}.`}</P></Section>) : <P quiet>Nothing measured yet.</P>}
          <P quiet>{'The first channel of a person counts. "Direct or not known" is everybody who came without a channel link, a tagged link or another website.'}</P>
          <H2>Channel links</H2>
          <P quiet>Use the site link where people read, the bot link where they already use Telegram.</P>
          <Fold title="Add a channel">{(close) => <DoForm name="growth_channel_save" submit="Save the channel" onDone={() => { close(); reload(); }} fields={[{ name: 'name', label: 'Name', required: true, max: 60 }, { name: 'code', label: 'Code (ref_ and up to 16 letters or digits)', kind: 'url', required: true, placeholder: 'ref_podcast', max: 20 }, { name: 'landing', label: 'Page it opens', kind: 'url', initial: '/' }]} />}</Fold>
          {d.channels.map((c) => (
            <Section key={c.code} title={c.name} hint={`Opens ${c.landing === '/' ? 'the home page' : c.landing}${c.utm_source ? `, also counts utm_source=${c.utm_source}` : ''}`}>
              {c.active ? null : <Badge kind="warn">Off</Badge>}
              <CopyLine name="Site link" text={`${siteBase}/r/${c.code}`} />
              {d.bot ? <CopyLine name="Bot link" text={`https://t.me/${encodeURIComponent(d.bot)}?start=${c.code}`} /> : null}
              <Tap key={String(c.active)} title={c.active ? 'Switch off' : 'Switch on'} name="growth_channel_save" set={{ code: c.code, active: !c.active }} onDone={reload} />
            </Section>))}
        </>);
      }}
    </Page>
  );
}

interface GscD { link: { status: string; last_sync_at: string | null; last_error: string | null; window_start: string | null; window_end: string | null; clicks: number | null; impressions: number | null; position: number | null } | null; pages: Array<{ path: string; clicks: number; impressions: number; position: number }>; queries: Array<{ query: string; page: string | null; clicks: number; impressions: number; position: number }>; coverage: Record<string, number>; not_indexed: Array<{ path: string; state: string }>; rewrite: unknown[] }
const place = (n: number | null) => (n === null ? 'none yet' : Number(n).toFixed(1));
function Search({ top, admin }: { top: ReactNode; admin: boolean }) {
  const go = useGo();
  return (
    <Page<GscD> load={load<GscD>('search')} topics={TOPICS}>
      {(d) => {
        const l = d.link;
        if (!l || l.status !== 'connected') return <>{top}<P quiet>{`Search Console is not connected yet, so there are no numbers to show.${admin ? '' : ' An Admin connects it on the SEO page.'}`}</P>{admin ? <Button title="Open the SEO page" kind="quiet" onPress={() => go('/admin/seo')} /> : null}</>;
        return (<>{top}
          <Tiles items={[{ k: 'Clicks', v: l.clicks ?? 0 }, { k: 'Times shown', v: l.impressions ?? 0 }, { k: 'Average place', v: place(l.position) }, { k: 'Pages in the index', v: d.coverage.indexed ?? 0 }, { k: 'Pages to rewrite', v: d.rewrite.length }]} />
          <P quiet>{`${l.window_start && l.window_end ? `${dueDay(l.window_start)} to ${dueDay(l.window_end)}. ` : ''}Last read ${when(l.last_sync_at) || 'not yet'}.${l.last_error ? ` Last problem: ${l.last_error}` : ''}`}</P>
          <Section title="What people searched for"><Lines none="No searches yet.">{d.queries.slice(0, 25).map((q) => `${q.query}${q.page ? ` (${q.page})` : ''} · ${plural(q.clicks, 'click')} · shown ${q.impressions} · place ${place(q.position)}`)}</Lines></Section>
          <Section title="Pages"><Lines none="No pages yet.">{d.pages.slice(0, 25).map((p) => `${p.path} · ${plural(p.clicks, 'click')} · shown ${p.impressions} · place ${place(p.position)}`)}</Lines></Section>
          <Section title="Pages that are not in the index"><Lines none="Every page that was checked is in the index.">{d.not_indexed.slice(0, 25).map((p) => `${p.path} · ${p.state}`)}</Lines></Section>
        </>);
      }}
    </Page>
  );
}
