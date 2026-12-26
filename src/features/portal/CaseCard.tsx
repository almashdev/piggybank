import Link from 'next/link';
import { label, usd } from '@/features/card/format';
import { Composer, type SavedReply } from './Composer';
import { Badge, Do, when } from './ui';

export interface Case { id: string; number: string; holder: string; type: string; reason: string; priority: string; status: string; first_reply_due: string; first_reply_at: string | null; decision_due: string; restricted: string; needs: string;
  outcome: string | null; return_status: string; return_cents: number | null; late: boolean; created_at: string; assignee: string | null; messages: Array<{ author: string; body: string; at: string; staff: string | null }> }

/** One case: what is restricted, the messages, the reply and (for an Admin) the decision and the return of the balance. */
export function CaseCard({ k, admin, path, replies, next, heading = true, name }: { k: Case; admin: boolean; path: string; replies: SavedReply[]; next?: string; heading?: boolean; name?: string }) {
  return (<article className="panel case">
    {heading && <h2><Link href={`/staff/cases?id=${k.id}`}>{k.number}</Link> · {label(k.type)}</h2>}
    <p className="tags"><Badge status={k.priority.toUpperCase()} /><Badge status={k.status} />{k.late && <Badge status="late" />}</p>
    <p className="hint">{label(k.reason)} · opened {when(k.created_at)} · first reply {k.first_reply_at ? `sent ${when(k.first_reply_at)}` : `due ${when(k.first_reply_due)}`} · decision due {when(k.decision_due)}{k.assignee ? ` · ${k.assignee}` : ''} · <Link href={`/staff/cardholders/${k.holder}`}>open the cardholder</Link></p>
    <dl className="pairs"><div><dt>Restricted</dt><dd>{k.restricted}</dd></div><div><dt>We need</dt><dd>{k.needs}</dd></div></dl>
    <div role="log" aria-label={`Messages on ${k.number}`}>{k.messages.map((m, i) => <p key={i} className={`bubble${m.author === 'user' ? '' : ' bubble--out'}`}>{m.body}<small>{m.author === 'user' ? 'Cardholder' : m.staff ?? 'System'} · {when(m.at)}</small></p>)}</div>
    {k.status !== 'closed' && <Composer name="card_case_reply" set={{ id: k.id }} path={path} draft={`case-${k.id}`} max={4000} submit="Send reply" replies={replies} vars={{ name, case: k.number }} next={next} note="The bot delivers it with your first name.">
      <details className="fold"><summary>Say what we need from them</summary>
        <label className="label" htmlFor={`n-${k.id}`}>What we need now (optional)</label><input className="input" id={`n-${k.id}`} name="needs" maxLength={500} />
        <label className="label" htmlFor={`w-${k.id}`}>Waiting on them?</label><select className="input" id={`w-${k.id}`} name="b:waiting" defaultValue="false"><option value="false">No, we still have work to do</option><option value="true">Yes, the next step is theirs</option></select></details></Composer>}
    {admin && ['open', 'waiting_on_you'].includes(k.status) && <Do tier="admin" name="card_case_decide" path={path} set={{ id: k.id }} submit="Decide this case" done="Saved. The person sees the decision now; sending back a larger balance first waits for a second Admin, under Approvals." confirm="The person sees the decision at once. Restored cards work again right away; a returned balance closes the account side and waits for you to send the money. A balance above the limit in Settings goes to a second Admin first.">
      <label className="label" htmlFor={`o-${k.id}`}>Outcome</label><select className="input" id={`o-${k.id}`} name="outcome" required defaultValue=""><option value="" disabled>Choose the outcome</option><option value="restored">Restored: cards work again</option><option value="returned">Closed: return the balance</option><option value="legal_hold">Legal hold</option><option value="resolved">Resolved (support)</option></select>
      <label className="label" htmlFor={`d-${k.id}`}>Decision, in a sentence the person can read</label><textarea className="input" id={`d-${k.id}`} name="decision" required minLength={10} maxLength={1000} /></Do>}
    {admin && k.return_status === 'pending' && <Do tier="admin" name="card_case_returned" path={path} set={{ id: k.id }} submit={`Record the return of ${usd(k.return_cents)}`} done="Recorded." confirm="Do this only after the money has left our wallet. The person is told that it was sent.">
      <label className="label" htmlFor={`ref-${k.id}`}>Transfer reference (for example the transaction hash)</label><input className="input" id={`ref-${k.id}`} name="ref" required minLength={6} maxLength={140} /></Do>}
  </article>);
}
