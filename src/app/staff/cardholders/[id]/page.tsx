import '@/styles/comms.css';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Do, Head, when } from '@/features/portal/ui';
import { getSession, isAdmin, read } from '@/lib/server/session';
import { viewAsStartAction } from '@/server/actions/view-as';
import { CardMirror } from '@/features/card/staff';
import { StaffDataCheck } from '@/features/portal/DataChecks';

interface D { cardholder: { id: string; email: string | null; status: string; created_at: string; last_sign_in_at: string | null; deletion_requested_at: string | null; delete_due_at: string | null; erased_at: string | null; blockers: string[] | null; terms_accepted: string | null }; lead_id: string | null; data_checks?: unknown;
  messages: Array<{ id: number; at: string; direction: 'in' | 'out'; body: string; by: string | null }> }
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [d, me] = await Promise.all([read<D | null>('staff', 'cardholder', { id }), getSession()]);
  if (!d) notFound();
  const c = d.cardholder, path = `/staff/cardholders/${id}`;
  return (<>
    <Head title={c.email ?? (c.erased_at ? 'Deleted account' : 'Telegram cardholder')} purpose="One cardholder: their account and the support thread. Your reply is saved here and emailed in the PiggyBank theme." topics={['support']}>
      <p>Status {c.status} · joined {when(c.created_at)} · last sign-in {when(c.last_sign_in_at) || 'never'} · terms {c.terms_accepted ?? 'not accepted'}{d.lead_id ? <> · <Link href={`/staff/leads/${d.lead_id}`}>their lead</Link></> : null}</p>
      <StaffDataCheck issues={d.data_checks} who={c.email ?? 'this cardholder'} subject="cardholder" id={id} path={path} />
      {c.erased_at && <p className="ok-note">This account was deleted on {when(c.erased_at)}. Only its money records are left.</p>}
      {c.delete_due_at && !c.erased_at && <div className="alert" role="status"><p>{c.status === 'closed' ? 'Closed.' : `Deletion asked ${when(c.deletion_requested_at)}.`} The cards end and everything personal is erased on {when(c.delete_due_at)}, by itself.</p>
        {c.blockers?.length ? <><p>It waits until this is settled:</p><ul>{c.blockers.map((b) => <li key={b}>{b}</li>)}</ul></> : <p>Nothing is in the way.</p>}</div>}</Head>
    <div role="log" aria-label="Messages">{d.messages.map((m) => <p key={m.id} className={`bubble${m.direction === 'out' ? ' bubble--out' : ''}`}>{m.body}<small>{m.direction === 'in' ? 'Cardholder' : m.by ?? 'Team'} · {when(m.at)}</small></p>)}</div>
    {c.status === 'active' && <div className="panel"><h2>Reply</h2><Do name="cardholder_reply" path={path} set={{ id }} submit="Send reply" done="Sent." inline={false}><textarea className="input" name="body" aria-label="Reply" required maxLength={4000} /></Do></div>}
    <CardMirror id={id} admin={!!me && isAdmin(me)} path={path} />
    {me && isAdmin(me) && c.status === 'active' && <form action={viewAsStartAction} className="panel"><input type="hidden" name="id" value={id} /><h2>View their account</h2>
      <p className="hint">Opens this person&apos;s account pages as they see them, read only, for a short time. Card data stays hidden. Each use is in the audit log.</p><button className="btn btn--sm" type="submit">View account (read only)</button></form>}
    {me && isAdmin(me) && c.delete_due_at && !c.erased_at && <div className="panel"><h2>Stop the deletion</h2><p className="hint">The account opens again and the person is told.</p>
      <Do tier="admin" name="cardholder_keep" path={path} set={{ id }} submit="Stop the deletion" done="Kept. The account is open." /></div>}
    {me && isAdmin(me) && c.status === 'active' && <div className="panel"><h2>Close this account</h2><p className="hint">The cards end now. Everything personal is erased after the holding period.</p>
      <Do tier="admin" name="cardholder_close" path={path} set={{ id }} submit="Close this account" done="Closed. It is erased after the holding period." /></div>}
  </>);
}
