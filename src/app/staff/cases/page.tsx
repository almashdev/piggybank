import Link from 'next/link';
import { Do, Head, Tabs, when } from '@/features/portal/ui';
import { getSession, isAdmin, read } from '@/lib/server/session';
import { label, usd } from '@/features/card/format';

export const metadata = { title: 'Cases' };
interface K { id: string; number: string; holder: string; type: string; reason: string; priority: string; status: string; first_reply_due: string; first_reply_at: string | null; decision_due: string; restricted: string; needs: string;
  outcome: string | null; return_status: string; return_cents: number | null; late: boolean; created_at: string; assignee: string | null; messages: Array<{ author: string; body: string; at: string; staff: string | null }> }
export default async function Page({ searchParams }: { searchParams: Promise<{ status?: string; id?: string }> }) {
  const sp = await searchParams, status = sp.id ? '' : sp.status ?? 'active';
  const [rows, me] = await Promise.all([read<K[]>('staff', 'card_cases', { status, id: sp.id ?? '' }), getSession()]);
  const admin = !!me && isAdmin(me), path = '/staff/cases';
  return (<>
    <Head title="Cases" purpose="Account actions and support cases. The person sees the case card at once; first human reply within the promised hours, a decision within 5 business days or a written update." topics={['cases']} />
    <Tabs base={path} name="status" value={status} options={[['active', 'Open'], ['decided', 'Decided'], ['closed', 'Closed'], ['', 'All']]} />
    {!rows.length && <p className="empty">No cases here. When a case opens it shows up at once, late ones first.</p>}
    {rows.map((k) => <article key={k.id} className="panel" style={{ marginTop: 16 }}>
      <h2>{k.number} · {label(k.type)} · {k.priority.toUpperCase()} {k.late && <span className="badge badge--hot">Late</span>}</h2>
      <p className="hint">{label(k.status)} · {label(k.reason)} · opened {when(k.created_at)} · first reply {k.first_reply_at ? `sent ${when(k.first_reply_at)}` : `due ${when(k.first_reply_due)}`} · decision due {when(k.decision_due)}{k.assignee ? ` · ${k.assignee}` : ''} · <Link href={`/staff/cardholders/${k.holder}`}>cardholder</Link></p>
      <p><strong>Restricted:</strong> {k.restricted} <strong>We need:</strong> {k.needs}</p>
      <div role="log" aria-label={`Messages on ${k.number}`}>{k.messages.map((m, i) => <p key={i} className={`bubble${m.author === 'user' ? '' : ' bubble--out'}`}>{m.body}<small>{m.author === 'user' ? 'Cardholder' : m.staff ?? 'System'} · {when(m.at)}</small></p>)}</div>
      {k.status !== 'closed' && <Do name="card_case_reply" guide="case-reply-send" path={path} set={{ id: k.id }} submit="Send reply" done="Sent. The bot delivers it with your first name." inline={false}>
        <label className="label" htmlFor={`b-${k.id}`}>Reply (the person sees it)</label><textarea className="input" id={`b-${k.id}`} name="body" data-guide="case-reply" required maxLength={4000} />
        <label className="label" htmlFor={`n-${k.id}`}>What we need now (optional)</label><input className="input" id={`n-${k.id}`} name="needs" maxLength={500} />
        <label className="label" htmlFor={`w-${k.id}`}>Waiting on them?</label><select className="input" id={`w-${k.id}`} name="b:waiting" defaultValue="false"><option value="false">No</option><option value="true">Yes</option></select></Do>}
      {admin && ['open', 'waiting_on_you'].includes(k.status) && <Do tier="admin" name="card_case_decide" path={path} set={{ id: k.id }} submit="Decide" done="Saved. The person sees the decision now; sending back a larger balance first waits for a second Admin, on the Cards page." inline={false}>
        <label className="label" htmlFor={`o-${k.id}`}>Outcome</label><select className="input" id={`o-${k.id}`} name="outcome" required><option value="restored">Restored: cards work again</option><option value="returned">Closed: return the balance</option><option value="legal_hold">Legal hold</option><option value="resolved">Resolved (support)</option></select>
        <label className="label" htmlFor={`d-${k.id}`}>Decision, in a sentence the person can read</label><textarea className="input" id={`d-${k.id}`} name="decision" required minLength={10} maxLength={1000} /></Do>}
      {admin && k.return_status === 'pending' && <Do tier="admin" name="card_case_returned" path={path} set={{ id: k.id }} submit={`Record the return of ${usd(k.return_cents)}`} done="Recorded." inline={false}>
        <label className="label" htmlFor={`ref-${k.id}`}>Transfer reference (for example the transaction hash)</label><input className="input" id={`ref-${k.id}`} name="ref" required minLength={6} maxLength={140} /></Do>}
    </article>)}
  </>);
}
