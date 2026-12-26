import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Badge, Do, Head, Table, waited, when } from '@/features/portal/ui';
import { label } from '@/features/card/format';
import { isAdmin, read, requireStaff } from '@/lib/server/session';
import { emailLead } from '@/server/actions/portal';
import { LeadEmailBox } from '@almash/kit/ui/lead-email-box';
import '@almash/kit/ui/lead-email.css';
import { PersonOnly } from '@/features/portal/PersonOnly';
import { who, type Lead } from '@/features/portal/lists';

interface Detail { lead: Lead; chat: string | null; notes: Array<{ at: string; body: string; by: string | null }>; signals: Array<{ at: string; kind: string; path: string; label: string }> }
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [me, d] = await Promise.all([requireStaff(`/staff/leads/${id}`), read<Detail | null>('staff', 'lead', { id })]);
  if (!d) notFound();
  const l = d.lead, path = `/staff/leads/${id}`;
  return (<>
    <Head title={who(l)} purpose="One lead: who they are, what they did on the site, and your notes." topics={['leads']}>
      <p className="tags"><Badge status={l.status} /><Badge status={l.level} />{l.person_only && <Badge status="only a person writes" />}</p>
      {l.why && <p>{l.why}{l.last_signal_at ? `, ${waited(l.last_signal_at)} ago` : ''}. <span className="hint">Interest {l.score}, it cools down with time.</span></p>}
      {l.source === 'unfinished_form' && !['won', 'lost', 'spam'].includes(l.status) && <p>They left their contact in a form and did not send it. Reach out once: say who you are, ask if something was unclear, and offer to finish it with them.</p>}
      <p className="hint">From {label(l.source)} · {when(l.created_at)}{l.owner ? ` · owner ${l.owner}` : ' · no owner'}</p>
    </Head>
    <div className="panel"><h2>Contact</h2>
      {l.email && <LeadEmailBox to={l.email} send={emailLead.bind(null, id)} />}
      {l.has_telegram && <p>Telegram{l.telegram_username ? `: @${l.telegram_username}` : ''}. {d.chat ? <Link href={`/staff/inbox?open=telegram:${d.chat}`}>Open the chat to reply</Link> : <Link href="/staff/inbox?channel=telegram&show=all">Open the inbox to reply</Link>}</p>}
      {l.message && <p className="bubble">{l.message}</p>}
      <div className="row">
        {!l.owner_id ? <Do name="lead_claim" path={path} set={{ id }} submit="Claim this lead" /> : (l.owner_id === me.staff_id || isAdmin(me)) && <Do name="lead_release" path={path} set={{ id }} submit="Release" done="Released. Anyone can claim it now." />}
        <Do name="lead_set_status" path={path} set={{ id }} submit="Set status">
          <select className="input" name="status" aria-label="Status" defaultValue={l.status}>{['new', 'contacted', 'qualified', 'won', 'lost', 'spam'].map((s) => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}</select>
        </Do>
      </div>
      <PersonOnly kind="lead" id={id} on={l.person_only} path={path} />
    </div>
    <div className="panel"><h2>Notes</h2>
      <Do name="lead_note" path={path} set={{ id }} submit="Add note" inline={false}><textarea className="input" name="body" aria-label="Note" required maxLength={2000} /></Do>
      {d.notes.map((n) => <p className="bubble" key={n.at}>{n.body}<small>{n.by} · {when(n.at)}</small></p>)}
    </div>
    <h2>What they did on the site</h2>
    <Table rows={d.signals} rowKey={(g) => g.at + g.kind} empty="No visit is linked to this lead." cols={[{ label: 'When', cell: (g) => when(g.at) }, { label: 'What', cell: (g) => g.label }, { label: 'Page', cell: (g) => g.path }]} />
  </>);
}
