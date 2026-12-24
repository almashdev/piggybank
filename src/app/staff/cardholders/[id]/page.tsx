import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Do, Head, when } from '@/features/portal/ui';
import { getSession, isAdmin, read } from '@/lib/server/session';
import { viewAsStartAction } from '@/server/actions/view-as';
import { CardMirror } from '@/features/card/staff';
import { StaffDataCheck } from '@/features/portal/DataChecks';

interface D { cardholder: { id: string; email: string | null; status: string; created_at: string; last_sign_in_at: string | null; deletion_requested_at: string | null; terms_accepted: string | null; close_blocks: string[] }; lead_id: string | null; data_checks?: unknown;
  messages: Array<{ id: number; at: string; direction: 'in' | 'out'; body: string; by: string | null; photos?: string[] }> }
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [d, me] = await Promise.all([read<D | null>('staff', 'cardholder', { id }), getSession()]);
  if (!d) notFound();
  const c = d.cardholder, path = `/staff/cardholders/${id}`;
  return (<>
    <Head title={c.email ?? 'Telegram cardholder'} purpose="One cardholder: their account and the support thread. Your reply is saved here and emailed in the PiggyBank theme." topics={['support']}>
      <p>Status {c.status} · joined {when(c.created_at)} · last sign-in {when(c.last_sign_in_at) || 'never'} · terms {c.terms_accepted ?? 'not accepted'}{d.lead_id ? <> · <Link href={`/staff/leads/${d.lead_id}`}>their lead</Link></> : null}</p>
      <StaffDataCheck issues={d.data_checks} who={c.email ?? 'this cardholder'} subject="cardholder" id={id} path={path} />
      {c.deletion_requested_at && <p className="alert">Deletion requested {when(c.deletion_requested_at)}. Close the account below: that ends every card at the issuer too.</p>}</Head>
    <div role="log" aria-label="Messages">{d.messages.map((m) => <p key={m.id} className={`bubble${m.direction === 'out' ? ' bubble--out' : ''}`}>{m.body}{(m.photos ?? []).map((id, i) => <a key={id} href={`/staff/support-photo/${id}`} style={{ display: 'block' }}>Open photo {i + 1}</a>)}<small>{m.direction === 'in' ? 'Cardholder' : m.by ?? 'Team'} · {when(m.at)}</small></p>)}</div>
    {c.status === 'active' && <div className="panel"><h2>Reply</h2><Do name="cardholder_reply" path={path} set={{ id }} submit="Send reply" done="Sent." inline={false}><textarea className="input" name="body" aria-label="Reply" required maxLength={4000} /></Do></div>}
    <CardMirror id={id} admin={!!me && isAdmin(me)} path={path} />
    {me && isAdmin(me) && c.status === 'active' && <form action={viewAsStartAction} className="panel"><input type="hidden" name="id" value={id} /><h2>View their account</h2>
      <p className="hint">Opens this person&apos;s account pages as they see them, read only, for a short time. Card data stays hidden. Each use is in the audit log.</p><button className="btn btn--sm" type="submit">View account (read only)</button></form>}
    {me && isAdmin(me) && <section className="panel"><h2>{c.status === 'closed' ? 'This account is closed' : 'Close this account'}</h2>
      {c.status === 'closed' ? <><p className="hint">Opening it again lets the person sign in. Ended cards stay ended.</p><Do tier="admin" name="cardholder_reopen" path={path} set={{ id }} submit="Open this account again" /></>
        : c.close_blocks.length ? <p>It cannot close yet. It still has {c.close_blocks.join(', ')}.</p>
        : <><p className="hint">Ends every card at the issuer and signs the person out everywhere. An Admin can open the account again.</p><Do tier="admin" name="cardholder_close" path={path} set={{ id }} submit="Close this account"><input className="input" name="confirm" aria-label="Type close to confirm" placeholder="Type close to confirm" required pattern="[Cc][Ll][Oo][Ss][Ee]" autoComplete="off" /></Do></>}</section>}
  </>);
}
