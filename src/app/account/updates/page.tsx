import { whenUtc } from '@/lib/dates';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { call } from '@/lib/db/repo';
import { getHolder } from '@/server/account';

interface Notices { unread: number; rows: Array<{ id: number; title: string; body: string; link: string; urgent: boolean; at: string; read: boolean }> }
// Every update we sent the cardholder, newest first: the same news as the email, kept in the account. Opening the page
// marks them read (never in a read-only view).
export default async function Page() {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  const n = await call<Notices>('ch_notices', { p_sid: h.sid, p_limit: 50 });
  if (n.unread && !h.view_as) await call('ch_notices_read', { p_sid: h.sid });
  return (<>
    <p className="kicker">Your account</p><h1>Your updates</h1>
    <p className="lead">Everything we sent you about your card, concierge orders and support, newest first. We email every update. When something cannot wait, the PiggyBank bot also messages you on Telegram.</p>
    <p><Link className="btn btn--sm" href="/account">Back to your card</Link></p>
    {n.rows.length ? <ul className="stack" style={{ listStyle: 'none', padding: 0 }}>{n.rows.map((r) => <li key={r.id} className="card" style={r.urgent && !r.read ? { borderColor: 'var(--accent)' } : undefined}>
      <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>{r.read ? null : <span className="badge badge--active">New</span>} {r.title}</h2>
      <p>{r.body}</p><p className="hint">{whenUtc(r.at)} · <Link href={r.link}>Open</Link></p></li>)}</ul>
      : <p className="muted">No updates yet. When we send you a quote or a reply, it shows here too.</p>}
  </>);
}
