import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Badge, Do, Head, when } from '@/features/portal/ui';
import { Composer, type SavedReply } from '@/features/portal/Composer';
import { first, Photos } from '@/features/portal/Thread';
import { getSession, isAdmin, read } from '@/lib/server/session';
import { settle } from '@/lib/settle';
import { viewAsStartAction } from '@/server/actions/view-as';
import { CardActions, CardCards, CardCases, CardMoney, CardSummary, cardHolder } from '@/features/card/staff';
import { StaffDataCheck } from '@/features/portal/DataChecks';

interface D { cardholder: { id: string; email: string | null; status: string; created_at: string; last_sign_in_at: string | null; deletion_requested_at: string | null; terms_accepted: string | null; close_blocks: string[] }; lead_id: string | null; data_checks?: unknown;
  messages: Array<{ id: number; at: string; direction: 'in' | 'out'; body: string; by: string | null; photos?: string[] }> }
const TABS: Array<[string, string]> = [['', 'Summary'], ['money', 'Money'], ['cards', 'Cards'], ['cases', 'Cases'], ['notes', 'Notes'], ['actions', 'Account actions']];
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { id } = await params, t = (await searchParams).tab ?? '', tab = TABS.some(([k]) => k === t) ? t : '';
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [d, me, h, replies, notes] = await Promise.all([read<D | null>('staff', 'cardholder', { id }), getSession(), cardHolder(id), settle(read<SavedReply[]>('staff', 'saved_replies'), [], 'saved replies'),
    tab === 'notes' ? read<Array<{ id: number; at: string; body: string; by: string | null }>>('staff', 'holder_notes', { id }) : []]);
  if (!d) notFound();
  const c = d.cardholder, path = `/staff/cardholders/${id}`, admin = !!me && isAdmin(me), name = c.email ?? (h?.telegram ? `@${h.telegram}` : 'Telegram cardholder');
  return (<>
    <Head title={name} purpose="One cardholder: the account at a glance, then money, cards, cases and notes." topics={['support', 'cases']}>
      <p className="tags"><Badge s={c.status} />{h && <Badge s={h.tier} />}</p>
      <p className="hint">Joined {when(c.created_at)} · last sign-in {when(c.last_sign_in_at) || 'never'} · terms {c.terms_accepted ?? 'not accepted'}{d.lead_id ? <> · <Link href={`/staff/leads/${d.lead_id}`}>their lead</Link></> : null}</p>
      {c.deletion_requested_at && <p className="alert">Deletion requested {when(c.deletion_requested_at)}. Return the balance first, then close the account under Account actions: that ends every card at the issuer too.</p>}</Head>
    <nav className="tabs" aria-label="Sections">{TABS.map(([k, l]) => <Link key={k} href={k ? `${path}?tab=${k}` : path} aria-current={k === tab ? 'page' : undefined}>{l}</Link>)}</nav>
    {!h && ['', 'money', 'cards', 'cases'].includes(tab) && <p className="hint">No card account to show yet.</p>}
    {tab === '' && <>
      {h && <CardSummary h={h} />}
      <StaffDataCheck issues={d.data_checks} who={c.email ?? 'this cardholder'} subject="cardholder" id={id} path={path} />
      <section className="panel"><h2>Support messages</h2>
        {!d.messages.length && <p className="hint">No messages yet. Your first message starts the thread.</p>}
        <div className="desk__log" role="log" aria-label="Messages">{d.messages.map((m) => <p key={m.id} className={`bubble${m.direction === 'out' ? ' bubble--out' : ''}`}>{m.body}<Photos ids={m.photos} /><small>{m.direction === 'in' ? 'Cardholder' : m.by ?? 'Team'} · {when(m.at)}</small></p>)}</div>
        {c.status === 'active' && <Composer name="cardholder_reply" set={{ id }} path={path} draft={`support-${id}`} max={4000} submit="Send reply" replies={replies} vars={{ name: first(null) }} note="Saved here and sent by email." />}</section></>}
    {tab === 'money' && h && <CardMoney h={h} admin={admin} path={path} />}
    {tab === 'cards' && h && <CardCards h={h} />}
    {tab === 'cases' && h && <CardCases h={h} />}
    {tab === 'notes' && <section className="panel"><h2>Notes for the team</h2><p className="hint">The cardholder never sees these. Write what the next person needs to know. Leave out card numbers and identity documents.</p>
      <Do name="holder_note" path={path} set={{ id }} submit="Add note" done="Added." inline={false}><label className="label" htmlFor="hn">Note</label><textarea className="input" id="hn" name="body" required maxLength={2000} /></Do>
      {notes.map((n) => <p className="bubble" key={n.id}>{n.body}<small>{n.by ?? 'Team'} · {when(n.at)}</small></p>)}</section>}
    {tab === 'actions' && <>
      {admin && c.status === 'active' && <form action={viewAsStartAction} className="panel"><input type="hidden" name="id" value={id} /><h2>View their account</h2>
        <p className="hint">Opens this person&apos;s account pages as they see them, read only, for a short time. Card data stays hidden. Each use is in the audit log.</p><button className="btn btn--sm" type="submit" data-guide="view-as">View account (read only)</button></form>}
      {h && c.status === 'active' && <CardActions h={h} admin={admin} path={path} />}
      {admin && <section className="panel"><h2>{c.status === 'closed' ? 'This account is closed' : 'Close this account'}</h2>
        {c.status === 'closed' ? <><p className="hint">Opening it again lets the person sign in. Ended cards stay ended.</p><Do tier="admin" name="cardholder_reopen" path={path} set={{ id }} submit="Open this account again" /></>
          : c.close_blocks.length ? <p>It cannot close yet. It still has {c.close_blocks.join(', ')}.</p>
          : <><p className="hint">Ends every card at the issuer and signs the person out everywhere. An Admin can open the account again.</p>
            <Do tier="admin" name="cardholder_close" path={path} set={{ id }} submit="Close this account" confirm="Every card ends at the issuer now, and ended cards stay ended.">
              <label className="label" htmlFor="cl">Type close to confirm</label><input className="input" id="cl" name="confirm" required pattern="[Cc][Ll][Oo][Ss][Ee]" autoComplete="off" /></Do></>}</section>}</>}
  </>);
}
