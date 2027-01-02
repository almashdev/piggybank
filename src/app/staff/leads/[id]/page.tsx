import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Badge, Do, Head, Table, waited, when } from '@/features/portal/ui';
import { label } from '@/features/card/format';
import { isAdmin, read, requireStaff } from '@/lib/server/session';
import { emailLead } from '@/server/actions/portal';
import { changeTeamCall } from '@/server/actions/team';
import type { Call } from '@/server/calls';
import { callWhen, OUR_ZONE } from '@/features/calls/times';
import { ActionForm } from '@/components/client';
import { LeadEmailBox } from '@almash/kit/ui/lead-email-box';
import '@almash/kit/ui/lead-email.css';
import { History } from '@/features/portal/History';
import { PersonOnly } from '@/features/portal/PersonOnly';
import { leadTurn, who, type Lead } from '@/features/portal/lists';

const local = (iso: string) => new Date(iso).toLocaleString('sv-SE', { timeZone: OUR_ZONE }).slice(0, 16).replace(' ', 'T');
interface Detail { lead: Lead; quiet: boolean; way: string | null; same: Lead[]; mail?: string | null; chat: string | null; calls: Call[]; notes: Array<{ at: string; body: string; by: string | null }>; signals: Array<{ at: string; kind: string; path: string; label: string }> }
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ before?: string }> }) {
  const { id } = await params, { before } = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [me, d] = await Promise.all([requireStaff(`/staff/leads/${id}`), read<Detail | null>('staff', 'lead', { id })]);
  if (!d) notFound();
  const l = d.lead, turn = leadTurn(l, me.staff_id, isAdmin(me)), path = `/staff/leads/${id}`;
  return (<>
    <Head title={who(l)} purpose="One lead: who they are, what they did on the site, and your notes." topics={['leads']}>
      <p className="tags"><Badge status={l.status} /><Badge status={l.level} />{l.person_only && <Badge status="only a person writes" />}</p>
      {l.why && <p>{l.why}{l.last_signal_at ? `, ${waited(l.last_signal_at)} ago` : ''}. <span className="hint">Interest {l.score}, it cools down with time.</span></p>}
      {l.source === 'unfinished_form' && !['won', 'lost', 'spam'].includes(l.status) && <p>They left their contact in a form and did not send it. Reach out once: say who you are, ask if something was unclear, and offer to finish it with them.</p>}
      <p className="hint">From {label(l.source)} · {when(l.created_at)}{l.owner ? ` · owner ${l.owner}` : ' · no owner'}</p>
      {turn.line && <p className="alert is-info">{turn.line}</p>}
    </Head>
    {d.same.length > 0 && <div className="panel"><h2>The same person?</h2><p className="hint">These leads share a visit, an address or an account with this one. Joining keeps every note and message here.</p>
      {d.same.map((o) => <div className="between" key={o.id}><p><Link href={`/staff/leads/${o.id}`}>{who(o)}</Link> <span className="hint">{label(o.source)} · {when(o.created_at)}</span></p><Do name="lead_merge" path={path} set={{ id, other: o.id }} submit="Join into this lead" done="Joined." confirm="The other lead goes, and its notes, messages and visits move here. This cannot be undone." /></div>)}</div>}
    {d.calls.length > 0 && <div className="panel" id="calls"><h2>{d.calls.length === 1 ? 'Call about the licence' : 'Calls about the licence'}</h2>
      {d.calls.map((c) => c.status === 'planned' && !c.over ? <div key={c.id}>
        <p><strong>{callWhen(c.at, OUR_ZONE)}</strong>, {c.minutes} minutes.{c.tz !== OUR_ZONE && callWhen(c.at, c.tz).includes('(') ? <span className="hint"> For them: {callWhen(c.at, c.tz).split(' (')[0]}.</span> : null}</p>
        <div className="row">{c.link ? <a className="btn btn--sm btn--primary" href={c.link} target="_blank" rel="noopener noreferrer">Join the call</a> : <p className="hint">No link for calls is set. An Admin enters it in Settings, Licensing.</p>}</div>
        <details className="fold"><summary>Move or cancel it</summary><div className="stack">
          <ActionForm action={changeTeamCall} submit="Move the call"><input type="hidden" name="id" value={c.id} /><input type="hidden" name="lead" value={id} />
            <div className="field"><label className="label" htmlFor={`call-${c.id}`}>New day and time (Toronto time)</label><input className="input" id={`call-${c.id}`} name="at" type="datetime-local" required defaultValue={local(c.at)} /></div></ActionForm>
          <ActionForm action={changeTeamCall} submit="Cancel the call" quiet><input type="hidden" name="id" value={c.id} /><input type="hidden" name="lead" value={id} /><input type="hidden" name="cancel" value="1" /></ActionForm>
          <p className="hint">They are told by email both times.</p></div></details></div>
        : <p key={c.id} className="hint">{callWhen(c.at, OUR_ZONE)}: {c.status === 'cancelled' ? 'cancelled' : 'over'}.</p>)}</div>}
    <div className="panel"><h2>Contact</h2>
      {d.quiet && <Do name="lead_follow_up" path={path} set={{ id }} submit={l.source === 'unfinished_form' && l.status === 'new' ? 'Send the finish link' : 'Follow up'} done="Sent. It goes once." confirm={l.source === 'unfinished_form' && l.status === 'new' ? 'They get one short email with a link to the form. It is sent once, ever.' : `They get one short message ${d.way === 'telegram' ? 'in Telegram' : 'by email'}, signed with your first name. It is sent once, ever.`} />}
      {l.email ? <LeadEmailBox to={l.email} send={emailLead.bind(null, id)} />
        : <Do name="lead_email_add" path={path} set={{ id }} submit="Add the address" done="Added. You can write to them now."><input className="input" name="email" type="email" required maxLength={254} aria-label="Their email address" placeholder="Their email address" autoComplete="off" /></Do>}
      {d.mail && <p><Link href={`/staff/inbox?open=email:${d.mail}`}>Open the emails with this person</Link></p>}
      {l.has_telegram && <p>Telegram{l.telegram_username ? `: @${l.telegram_username}` : ''}. {d.chat ? <Link href={`/staff/inbox?open=telegram:${d.chat}`}>Open the chat to reply</Link> : <Link href="/staff/inbox?channel=telegram&show=all">Open the inbox to reply</Link>}</p>}
      {l.message && <p className="bubble">{l.message}</p>}
      <div className="row">
        {!l.owner_id ? !turn.locked && <Do name="lead_claim" path={path} set={{ id }} submit="Claim this lead" /> : (l.owner_id === me.staff_id || isAdmin(me)) && <Do name="lead_release" path={path} set={{ id }} submit="Release" done="Released. It goes out to the team again." />}
        <Do name="lead_set_status" path={path} set={{ id }} submit="Set status">
          <select className="input" name="status" aria-label="Status" defaultValue={l.status}>{['new', 'contacted', 'qualified', 'won', 'lost', 'spam'].map((s) => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}</select>
        </Do>
      </div>
      <PersonOnly kind="lead" id={id} on={l.person_only} path={path} />
    </div>
    <div className="panel"><h2>Notes</h2>
      <Do name="lead_note" path={path} set={{ id }} submit="Add note" inline={false}><textarea className="input" name="body" aria-label="Note" required maxLength={2000} /></Do>
      {d.notes.map((n) => <p className="bubble" key={n.at}>{n.body}<small>{n.by ?? 'The site'} · {when(n.at)}</small></p>)}
    </div>
    <History lead={id} before={before} path={path} />
    <h2>What they did on the site</h2>
    <Table rows={d.signals} rowKey={(g) => g.at + g.kind} empty="No visit is linked to this lead." cols={[{ label: 'When', cell: (g) => when(g.at) }, { label: 'What', cell: (g) => g.label }, { label: 'Page', cell: (g) => g.path }]} />
  </>);
}
