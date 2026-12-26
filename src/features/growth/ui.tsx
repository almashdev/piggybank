import Link from 'next/link';
import { Cards, Do, Head, Rows, Table, Tabs, Tiles, when } from '@/features/portal/ui';
import { label } from '@/features/card/format';
import { botLink } from '@/integrations/telegram';
import { getSession, read } from '@/lib/server/session';
import { SITE } from '@/lib/site';
import { Campaigns, type CampaignData } from './campaigns';
import { Greetings, type GreetingData } from './greetings';
import { Ext, F, day, longDay, money } from './fields';
import { CARE_DAYS, torontoToday } from './holidays';

const P = '/staff/growth';
const VIEWS: Array<[string, string]> = [['week', 'This week'], ['links', 'Backlinks and listings'], ['campaigns', 'Holiday campaigns'], ['greetings', 'Holiday greetings'], ['profile', 'Business profile'], ['chatgpt', 'ChatGPT profile'], ['ai', 'AI answers'], ['community', 'Community posts'], ['channels', 'Sign-ups by channel'], ['search', 'Search Console']];
const b = (tone: string, text: string) => <span className={`badge badge--${tone}`}>{text}</span>;
const num = (n: number) => <span className="num">{n.toLocaleString('en-CA')}</span>;
type Sp = Record<string, string | undefined>;

export async function GrowthDesk({ sp }: { sp: Sp }) {
  const view = VIEWS.some(([v]) => v === sp.view) ? sp.view! : 'week', s = await getSession(), admin = s?.role === 'admin' || s?.role === 'super_admin';
  return (<>
    <Head title="Growth desk" purpose="The jobs of the week, the sites that link to us, holiday emails, what AI assistants say about us, posts in communities and where sign-ups come from." topics={['growth']} />
    <Tabs base={P} name="view" value={view} options={VIEWS} />
    {view === 'week' && <Week />}{view === 'links' && <Links status={sp.status ?? 'all'} />}
    {view === 'campaigns' && <><Campaigns d={await read<CampaignData>('staff', 'growth', { view })} path={`${P}?view=campaigns`} admin={admin} /><section className="panel"><h2>Days to treat with care</h2><p className="hint">Heritage months and days of remembrance. A plain, respectful post fits; a sale does not.</p><ul className="facts-line">{CARE_DAYS.map(([w, n]) => <li key={n}><b>{n}</b> {w}</li>)}</ul></section></>}
    {view === 'greetings' && <Greetings d={await read<GreetingData>('staff', 'growth_greetings')} admin={false} />}
    {view === 'profile' && <Profile kind="business" />}{view === 'chatgpt' && <Profile kind="chatgpt" />}
    {view === 'ai' && <Ai />}{view === 'community' && <Community admin={admin} />}{view === 'channels' && <ChannelStats days={sp.days ?? '30'} />}{view === 'search' && <Search admin={admin} />}
  </>);
}

interface Week { week: string; jobs: Array<{ id: string; week: string; title: string; url: string | null; note: string | null; routine: boolean; done_at: string | null; done_by: string | null }>; counts: { live: number; lost: number; waiting: number; drafts: number; signups: number }; profile_last: string | null; ai_last: string | null }
async function Week() {
  const d = await read<Week>('staff', 'growth', { view: 'week' }), left = d.jobs.filter((j) => !j.done_at).length;
  return (<>
    <Tiles items={[{ k: 'Sign-ups in 7 days', v: d.counts.signups, href: `${P}?view=channels&days=7` }, { k: 'Live links', v: d.counts.live, href: `${P}?view=links&status=live` }, { k: 'Lost links', v: d.counts.lost, href: `${P}?view=links&status=lost`, warn: d.counts.lost > 0 },
      { k: 'Posts to approve', v: d.counts.waiting, href: `${P}?view=community` }, { k: 'Holiday drafts', v: d.counts.drafts, href: `${P}?view=campaigns` }]} />
    <section className="panel"><h2>Jobs of the week of {longDay(day(d.week))}</h2>
      <p className="hint">{left ? `${left} to do.` : 'All done.'} The usual jobs come back every Monday. Business profile last checked {d.profile_last ? longDay(day(d.profile_last)) : 'never'}, AI answers {d.ai_last ? longDay(day(d.ai_last)) : 'never'}.</p>
      {d.jobs.length ? <Rows id="growth-jobs" className="jobs">{d.jobs.map((j) => <li key={j.id} className={j.done_at ? 'is-done' : undefined}><div><strong>{j.title}</strong>{!j.done_at && j.week !== d.week && <> {b('warm', 'from an earlier week')}</>}{j.note && <p className="hint">{j.note}</p>}{j.done_at && <p className="hint">Done {when(j.done_at)}{j.done_by ? ` by ${j.done_by}` : ''}</p>}</div>
        <span className="row">{j.url && !j.done_at && <Link className="btn btn--sm" href={j.url}>Open</Link>}<Do name="growth_job_done" path={P} set={{ id: j.id, done: !j.done_at }} submit={j.done_at ? 'Not done yet' : 'Mark as done'} done="Saved." /></span></li>)}</Rows>
        : <p className="empty">No jobs yet. The list of the week is made within 15 minutes.</p>}
      <details><summary>Add a job</summary><Do name="growth_job_save" path={P} submit="Add the job" done="Added." inline={false}><div className="gf"><F id="gj-t" label="What to do"><input className="input" name="title" required minLength={3} maxLength={200} /></F><F id="gj-n" label="Note (optional)"><input className="input" name="note" maxLength={500} /></F></div></Do></details></section>
  </>);
}

interface LinkRow { id: string; kind: string; site: string; address: string | null; live_url: string | null; status: string; owner_id: string | null; owner: string | null; cost_cents: number; currency: string; notes: string | null; check_state: string | null; checked_at: string | null; check_note: string | null; fails: number }
const LS: Array<[string, string]> = [['all', 'All'], ['idea', 'To do'], ['asked', 'Asked'], ['live', 'Live'], ['lost', 'Lost'], ['declined', 'Declined']];
const LT: Record<string, string> = { live: 'ok', lost: 'failed', asked: 'new' }, CT: Record<string, [string, string]> = { ok: ['ok', 'Link found'], no_link: ['failed', 'No link on the page'], gone: ['failed', 'Page is gone'], error: ['warm', 'No answer'], refused: ['warm', 'Address not allowed'] };
function LinkFields({ l, staff }: { l?: LinkRow; staff: Array<{ id: string; name: string }> }) {
  const k = l?.id.slice(0, 8) ?? 'new';
  return (<div className="gf">
    <F id={`ls-${k}`} label="Site"><input className="input" name="site" defaultValue={l?.site} required minLength={2} maxLength={120} /></F>
    <F id={`lk-${k}`} label="Kind"><select className="input" name="kind" defaultValue={l?.kind ?? 'backlink'}><option value="backlink">Backlink</option><option value="listing">Listing</option><option value="mention">Mention</option></select></F>
    <F id={`lt-${k}`} label="Status"><select className="input" name="status" defaultValue={l?.status ?? 'idea'}>{LS.slice(1).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></F>
    <F id={`la-${k}`} label="Where to ask or sign up (optional)"><input className="input" name="address" type="url" inputMode="url" placeholder="https://" defaultValue={l?.address ?? ''} maxLength={500} /></F>
    <F id={`ll-${k}`} label="Page with our link (needed when live)"><input className="input" name="live_url" type="url" inputMode="url" placeholder="https://" defaultValue={l?.live_url ?? ''} maxLength={500} /></F>
    <F id={`lo-${k}`} label="Owner"><select className="input" name="owner_id" defaultValue={l?.owner_id ?? ''}><option value="">Nobody yet</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></F>
    <F id={`lc-${k}`} label="Cost (0 when free)"><input className="input" name="cost" inputMode="decimal" defaultValue={l ? (l.cost_cents / 100).toFixed(2) : '0'} /></F>
    <F id={`lu-${k}`} label="Currency"><input className="input" name="currency" defaultValue={l?.currency ?? 'CAD'} pattern="[A-Za-z]{3}" maxLength={3} /></F>
    <F id={`ln-${k}`} label="Notes" wide><textarea className="input" name="notes" rows={2} defaultValue={l?.notes ?? ''} maxLength={1000} /></F>
  </div>);
}
async function Links({ status }: { status: string }) {
  const st = LS.some(([v]) => v === status) ? status : 'all', d = await read<{ staff: Array<{ id: string; name: string }>; spent: Record<string, number>; rows: LinkRow[] }>('staff', 'growth', { view: 'links', status: st }), path = `${P}?view=links&status=${st}`;
  return (<>
    <nav className="tabs" aria-label="Status">{LS.map(([v, l]) => <Link key={v} href={`${P}?view=links&status=${v}`} aria-current={v === st ? 'page' : undefined}>{l}</Link>)}</nav>
    <p className="hint">The site looks at every live link once a week and says when it is gone. Spent so far: {Object.entries(d.spent).map(([c, n]) => money(n, c)).join(', ') || 'nothing'}.</p>
    <section className="panel"><details><summary>Add a site</summary><Do name="growth_link_save" path={path} submit="Add the site" done="Added." inline={false}><LinkFields staff={d.staff} /></Do></details></section>
    {!d.rows.length && <p className="empty">{st === 'all' ? 'No sites yet. Add the first directory, article or listing above.' : 'No sites with this status.'}</p>}
    <Cards id="growth-links">{d.rows.map((l) => <section className="panel" key={l.id}><h2>{l.site} {b(LT[l.status] ?? 'off', LS.find(([v]) => v === l.status)?.[1] ?? l.status)}</h2>
      <ul className="facts-line"><li>{label(l.kind)}</li><li>Owner: <b>{l.owner ?? 'nobody yet'}</b></li><li>Cost: <b>{l.cost_cents ? money(l.cost_cents, l.currency) : 'free'}</b></li>{l.address && <li><Ext href={l.address}>Where to ask</Ext></li>}{l.live_url && <li><Ext href={l.live_url}>Page with our link</Ext></li>}</ul>
      {l.live_url && <p className="row">{l.check_state ? b(CT[l.check_state]?.[0] ?? 'off', CT[l.check_state]?.[1] ?? l.check_state) : b('queued', 'Check waiting')}<span className="hint">{l.checked_at ? `${l.check_note ?? ''} Checked ${when(l.checked_at)}.` : 'The first check runs within the hour.'}</span></p>}
      {l.notes && <p>{l.notes}</p>}
      <div className="row">{l.live_url && <Do name="growth_link_recheck" path={path} set={{ id: l.id }} submit="Check again" done="It is checked within the hour." />}</div>
      <details><summary>Edit</summary><Do name="growth_link_save" path={path} set={{ id: l.id }} submit="Save" done="Saved." inline={false}><LinkFields l={l} staff={d.staff} /></Do></details></section>)}</Cards>
  </>);
}

interface ProfileRow { id: string; on_day: string; result: string; checks: Record<string, boolean>; url: string | null; note: string | null; by: string | null }
const CHECKS: Record<'business' | 'chatgpt', Array<[string, string]>> = {
  business: [['name', 'Name and category are right'], ['hours', 'Contact details and hours are right'], ['links', 'The website and bot links open'], ['photos', 'Pictures are ours and current'], ['reviews', 'New reviews are answered'], ['posts', 'A new post is up this week']],
  chatgpt: [['name', 'The name and picture are right'], ['description', 'The description matches the site'], ['links', 'The links open'], ['answers', 'Answers about fees match the fees page']]
};
async function Profile({ kind }: { kind: 'business' | 'chatgpt' }) {
  const view = kind === 'business' ? 'profile' : 'chatgpt', { rows } = await read<{ rows: ProfileRow[] }>('staff', 'growth', { view });
  const R: Record<string, [string, string]> = { ok: ['ok', 'All fine'], changed: ['new', 'Changed'], problem: ['failed', 'Problem'] };
  return (<>
    <section className="panel"><h2>{kind === 'business' ? 'Check the business profile' : 'Log a look at the ChatGPT profile'}</h2>
      <p className="hint">{kind === 'business' ? 'Once a week: open the profile, tick what is right and write down what changed. The desk reminds you when a week has none.' : 'Our entry in ChatGPT, such as a custom GPT or its description of us. Write down each change so the next person knows what is live.'}</p>
      <Do name="growth_profile_save" path={`${P}?view=${view}`} set={{ profile: kind }} submit="Save this check" done="Saved." inline={false}><div className="gf">
        {CHECKS[kind].map(([k, l]) => <label className="check" key={k}><input type="checkbox" name={`b:c_${k}`} /> {l}</label>)}
        <F id="gp-r" label="Result"><select className="input" name="result" defaultValue="ok"><option value="ok">All fine</option><option value="changed">I changed something</option><option value="problem">There is a problem</option></select></F>
        <F id="gp-u" label="Link of the profile (optional)"><input className="input" name="url" type="url" inputMode="url" placeholder="https://" maxLength={500} /></F>
        <F id="gp-n" label="What changed or what is wrong" wide><textarea className="input" name="note" rows={2} maxLength={1000} /></F></div></Do></section>
    <h2>Log</h2>
    <Table rows={rows} rowKey={(r) => r.id} empty="No checks yet." cols={[{ label: 'Day', cell: (r) => <span className="num">{day(r.on_day)}</span> }, { label: 'Result', cell: (r) => b(R[r.result]?.[0] ?? 'off', R[r.result]?.[1] ?? r.result) },
      { label: 'Right', cell: (r) => `${Object.values(r.checks).filter(Boolean).length} of ${CHECKS[kind].length}` }, { label: 'Note', cell: (r) => <span className="cell-text">{r.note}</span> }, { label: 'Link', cell: (r) => (r.url ? <Ext href={r.url}>Open</Ext> : '') }, { label: 'By', cell: (r) => r.by }]} />
  </>);
}

const ENGINES = ['ChatGPT', 'Gemini', 'Claude', 'Perplexity', 'Copilot', 'Google AI answers', 'Other'];
interface AiD { questions: Array<{ id: string; question: string; active: boolean; latest: Array<{ engine: string; appears: boolean; place: number | null; on_day: string }> }>; rows: Array<{ id: string; question: string; engine: string; on_day: string; appears: boolean; place: number | null; cited_url: string | null; note: string | null; by: string | null }> }
async function Ai() {
  const d = await read<AiD>('staff', 'growth', { view: 'ai' }), path = `${P}?view=ai`, on = d.questions.filter((q) => q.active), latest = on.flatMap((q) => q.latest), yes = latest.filter((x) => x.appears).length;
  return (<>
    <Tiles items={[{ k: 'Questions we ask', v: on.length }, { k: 'Latest answers that name us', v: latest.length ? `${yes} of ${latest.length}` : 'none yet' }]} />
    <section className="panel"><h2>Log an answer</h2><p className="hint">Ask the question in the assistant, in a new chat, then write down whether we are named and in which place.</p>
      {on.length ? <Do name="growth_ai_save" path={path} submit="Save the answer" done="Saved." inline={false}><div className="gf">
        <F id="ga-q" label="Question" wide><select className="input" name="question_id">{on.map((q) => <option key={q.id} value={q.id}>{q.question}</option>)}</select></F>
        <F id="ga-e" label="Asked in"><select className="input" name="engine">{ENGINES.map((e) => <option key={e}>{e}</option>)}</select></F><F id="ga-d" label="Day"><input className="input" type="date" name="on_day" defaultValue={torontoToday()} max={torontoToday()} required /></F>
        <F id="ga-a" label="Are we named"><select className="input" name="appears"><option value="no">No</option><option value="yes">Yes</option></select></F><F id="ga-p" label="Place in the list (optional)"><input className="input" name="place" inputMode="numeric" pattern="[0-9]{1,2}" /></F>
        <F id="ga-u" label="Page it cites (optional)"><input className="input" name="cited_url" type="url" inputMode="url" placeholder="https://" maxLength={500} /></F><F id="ga-n" label="Note" wide><input className="input" name="note" maxLength={1000} /></F></div></Do> : <p className="empty">Add a question first.</p>}</section>
    <section className="panel"><h2>Questions</h2>{d.questions.length ? <Rows id="growth-questions" className="jobs">{d.questions.map((q) => <li key={q.id} className={q.active ? undefined : 'is-done'}><div><strong>{q.question}</strong><p className="hint">{q.latest.length ? q.latest.map((x) => `${x.engine}: ${x.appears ? (x.place ? `named, place ${x.place}` : 'named') : 'not named'}`).join('. ') : 'Not asked yet.'}</p></div>
      <Do name="growth_question_save" path={path} set={{ id: q.id, active: !q.active }} submit={q.active ? 'Stop asking' : 'Ask again'} done="Saved." /></li>)}</Rows> : <p className="empty">No questions yet.</p>}
      <details><summary>Add a question</summary><Do name="growth_question_save" path={path} submit="Add the question" done="Added." inline={false}><F id="gq-n" label="Question, in the words a person would use"><input className="input" name="question" required minLength={5} maxLength={300} /></F></Do></details></section>
    <h2>Answers over time</h2>
    <Table rows={d.rows} rowKey={(r) => r.id} empty="No answers logged yet." cols={[{ label: 'Day', cell: (r) => <span className="num">{day(r.on_day)}</span> }, { label: 'Assistant', cell: (r) => r.engine }, { label: 'Question', cell: (r) => <span className="cell-text">{r.question}</span> },
      { label: 'Named', cell: (r) => (r.appears ? b('ok', r.place ? `Yes, place ${r.place}` : 'Yes') : b('off', 'No')) }, { label: 'Cites', cell: (r) => (r.cited_url ? <Ext href={r.cited_url}>Open</Ext> : '') }, { label: 'Note', cell: (r) => <span className="cell-text">{r.note}</span> }, { label: 'By', cell: (r) => r.by }]} />
  </>);
}

interface PostRow { id: string; place: string; community: string; title: string; body: string; plan_on: string | null; status: string; decision_note: string | null; live_url: string | null; by: string | null; decider: string | null; mine: boolean }
const PS: Record<string, [string, string]> = { waiting: ['queued', 'Waiting for approval'], approved: ['active', 'Approved'], changes: ['warm', 'Changes asked'], posted: ['ok', 'Posted'], dropped: ['off', 'Dropped'] };
function PostFields({ p }: { p?: PostRow }) {
  const k = p?.id.slice(0, 8) ?? 'new';
  return (<div className="gf"><F id={`pp-${k}`} label="Where"><select className="input" name="place" defaultValue={p?.place ?? 'reddit'}><option value="reddit">Reddit</option><option value="forum">Forum</option><option value="group">Group</option><option value="other">Somewhere else</option></select></F>
    <F id={`pc-${k}`} label="Community, such as r/ and its name"><input className="input" name="community" defaultValue={p?.community} required minLength={2} maxLength={120} /></F><F id={`pd-${k}`} label="Day to post"><input className="input" type="date" name="plan_on" defaultValue={day(p?.plan_on)} /></F>
    <F id={`pt-${k}`} label="Title" wide><input className="input" name="title" defaultValue={p?.title} required minLength={5} maxLength={300} /></F><F id={`pb-${k}`} label="Text" wide><textarea className="input" name="body" defaultValue={p?.body} rows={6} required minLength={20} maxLength={8000} /></F>
    <label className="check wide"><input type="checkbox" name="b:rules_read" required /> I read the rules of this community, and the post says that we work for PiggyBank.</label></div>);
}
async function Community({ admin }: { admin: boolean }) {
  const { rows } = await read<{ rows: PostRow[] }>('staff', 'growth', { view: 'community' }), path = `${P}?view=community`;
  return (<>
    <section className="panel"><h2>Plan a post</h2><p className="hint">For Reddit, forums and groups. An Admin approves the exact text, then a person posts it by hand from our own account. We always say who we are, and one answer that helps is worth more than five adverts.</p>
      <details><summary>Write a post</summary><Do name="growth_post_save" path={path} submit="Send for approval" done="Sent for approval." inline={false}><PostFields /></Do></details></section>
    {!rows.length && <p className="empty">No posts planned yet.</p>}
    <Cards id="growth-posts">{rows.map((p) => <section className="panel" key={p.id}><h2>{p.title} {b(PS[p.status]?.[0] ?? 'off', PS[p.status]?.[1] ?? p.status)}</h2>
      <ul className="facts-line"><li>{label(p.place)}: <b>{p.community}</b></li><li>{p.plan_on ? `Planned for ${longDay(day(p.plan_on))}` : 'No day set'}</li><li>By {p.by ?? 'a former member'}</li>{p.decider && <li>Decided by {p.decider}</li>}{p.live_url && <li><Ext href={p.live_url}>Open the live post</Ext></li>}</ul>
      <p className="bubble">{p.body}</p>{p.decision_note && <p className="hint">Note from the approver: {p.decision_note}</p>}
      {admin && p.status === 'waiting' && <div className="row"><Do tier="admin" name="growth_post_decide" path={path} set={{ id: p.id, to: 'approved' }} submit="Approve this text" done="Approved." />
        <Do tier="admin" name="growth_post_decide" path={path} set={{ id: p.id, to: 'changes' }} submit="Ask for changes" done="Sent back."><input className="input" name="note" aria-label="What to change" placeholder="What to change" required minLength={3} maxLength={500} /></Do></div>}
      {p.status === 'approved' && <Do name="growth_post_posted" path={path} set={{ id: p.id }} submit="Mark as posted" done="Saved." inline={false}><F id={`pu-${p.id.slice(0, 8)}`} label="Link of the live post"><input className="input" name="url" type="url" inputMode="url" placeholder="https://" required /></F></Do>}
      {['waiting', 'changes', 'approved'].includes(p.status) && <><details><summary>Edit (it goes back for approval)</summary><Do name="growth_post_save" path={path} set={{ id: p.id }} submit="Save and send for approval" done="Sent for approval." inline={false}><PostFields p={p} /></Do></details>
        <div className="row"><Do name="growth_post_posted" path={path} set={{ id: p.id, drop: true }} submit="Drop it" done="Dropped." /></div></>}
    </section>)}</Cards>
  </>);
}

interface ChD { days: number | null; bot: string; rows: Array<{ label: string; code: string | null; clicks: number; visitors: number; leads: number; tg_signups: number; email_signups: number; topped_up: number }>; channels: Array<{ code: string; name: string; landing: string; utm_source: string | null; active: boolean }> }
async function ChannelStats({ days }: { days: string }) {
  const dv = ['7', '30', '90', 'all'].includes(days) ? days : '30', d = await read<ChD>('staff', 'growth', { view: 'channels', days: dv }), path = `${P}?view=channels&days=${dv}`, sum = d.rows.reduce((n, r) => n + r.tg_signups + r.email_signups, 0);
  return (<>
    <nav className="tabs" aria-label="Time">{([['7', '7 days'], ['30', '30 days'], ['90', '90 days'], ['all', 'All time']] as const).map(([v, l]) => <Link key={v} href={`${P}?view=channels&days=${v}`} aria-current={v === dv ? 'page' : undefined}>{l}</Link>)}</nav>
    <p>{sum ? `${sum} ${sum === 1 ? 'sign-up' : 'sign-ups'} in this time, by where they came from.` : 'No sign-ups in this time yet.'}</p>
    <Table list={{ tools: false }} rows={d.rows} rowKey={(r) => r.label} empty="Nothing measured yet." cols={[{ label: 'Channel', cell: (r) => <span className="cell-text">{r.label}</span> }, { label: 'Link clicks', cell: (r) => num(r.clicks) }, { label: 'Visitors', cell: (r) => num(r.visitors) }, { label: 'Leads', cell: (r) => num(r.leads) },
      { label: 'Telegram sign-ups', cell: (r) => num(r.tg_signups) }, { label: 'Email sign-ups', cell: (r) => num(r.email_signups) }, { label: 'Topped up', cell: (r) => num(r.topped_up) }]} />
    <p className="hint">The first channel of a person counts. &quot;Direct or not known&quot; is everybody who came without a channel link, a tagged link or another website.</p>
    <section className="panel"><h2>Channel links</h2><p className="hint">Use the site link where people read, the bot link where they already use Telegram.</p>
      <Rows id="growth-channels" className="jobs">{d.channels.map((c) => <li key={c.code} className={c.active ? undefined : 'is-done'}><div><strong>{c.name}</strong><p className="hint mono">{SITE.origin}/r/<wbr />{c.code}</p>{d.bot && <p className="hint mono">{botLink(d.bot, '')}<wbr />?start=<wbr />{c.code}</p>}<p className="hint">Opens {c.landing === '/' ? 'the home page' : c.landing}{c.utm_source ? `, also counts utm_source=${c.utm_source}` : ''}</p></div>
        <Do name="growth_channel_save" path={path} set={{ code: c.code, active: !c.active }} submit={c.active ? 'Switch off' : 'Switch on'} done="Saved." /></li>)}</Rows>
      <details><summary>Add a channel</summary><Do name="growth_channel_save" path={path} submit="Save the channel" done="Saved." inline={false}><div className="gf"><F id="gc-n" label="Name"><input className="input" name="name" required maxLength={60} /></F><F id="gc-c" label="Code (ref_ and up to 16 letters or digits)"><input className="input" name="code" placeholder="ref_podcast" required pattern="ref_[a-z0-9]{1,16}" /></F><F id="gc-l" label="Page it opens"><input className="input" name="landing" defaultValue="/" pattern="/[^ ]*" /></F></div></Do></details></section>
  </>);
}

interface GscD { link: { status: string; last_sync_at: string | null; last_error: string | null; window_start: string | null; window_end: string | null; clicks: number | null; impressions: number | null; ctr: number | null; position: number | null } | null; pages: Array<{ path: string; clicks: number; impressions: number; position: number }>; queries: Array<{ query: string; page: string | null; clicks: number; impressions: number; position: number }>; coverage: Record<string, number>; not_indexed: Array<{ path: string; state: string }>; rewrite: Array<{ path: string; reason: string }> }
async function Search({ admin }: { admin: boolean }) {
  const d = await read<GscD>('staff', 'growth', { view: 'search' }), l = d.link, at = (n: number | null) => (n === null ? 'none yet' : Number(n).toFixed(1));
  if (!l || l.status !== 'connected') return <p className="empty">Search Console is not connected yet, so there are no numbers to show. {admin ? <Link href="/admin/seo">Connect it on the SEO page</Link> : 'An Admin connects it on the SEO page.'}</p>;
  return (<>
    <Tiles items={[{ k: 'Clicks', v: l.clicks ?? 0 }, { k: 'Times shown', v: l.impressions ?? 0 }, { k: 'Average place', v: at(l.position) }, { k: 'Pages in the index', v: d.coverage.indexed ?? 0 }, { k: 'Pages to rewrite', v: d.rewrite.length }]} />
    <p className="hint">{l.window_start ? `${longDay(day(l.window_start))} to ${longDay(day(l.window_end))}. ` : ''}Last read {when(l.last_sync_at) || 'not yet'}.{l.last_error ? ` Last problem: ${l.last_error}` : ''}</p>
    <h2>What people searched for</h2>
    <Table rows={d.queries.slice(0, 25)} rowKey={(q) => `${q.query}${q.page}`} empty="No searches yet." cols={[{ label: 'Search', cell: (q) => <span className="cell-text">{q.query}</span> }, { label: 'Page', cell: (q) => q.page }, { label: 'Clicks', cell: (q) => num(q.clicks) }, { label: 'Shown', cell: (q) => num(q.impressions) }, { label: 'Place', cell: (q) => <span className="num">{at(q.position)}</span> }]} />
    <h2>Pages</h2>
    <Table rows={d.pages.slice(0, 25)} rowKey={(p) => p.path} empty="No pages yet." cols={[{ label: 'Page', cell: (p) => p.path }, { label: 'Clicks', cell: (p) => num(p.clicks) }, { label: 'Shown', cell: (p) => num(p.impressions) }, { label: 'Place', cell: (p) => <span className="num">{at(p.position)}</span> }]} />
    <h2>Pages that are not in the index</h2>
    <Table rows={d.not_indexed.slice(0, 25)} rowKey={(p) => p.path} empty="Every page that was checked is in the index." cols={[{ label: 'Page', cell: (p) => p.path }, { label: 'What Google says', cell: (p) => p.state }]} />
  </>);
}
