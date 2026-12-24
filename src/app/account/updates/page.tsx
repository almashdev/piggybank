import { at } from '@/features/card/format';
import { Empty, Footer } from '@/features/card/ui';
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
    <h1>Updates</h1>
    <p className="muted">Everything we sent you, newest first. Urgent ones also reach you by Telegram.</p>
    {n.rows.length ? <ul className="tx">{n.rows.map((r) => <li key={r.id}><Link className="tx__row" href={r.link}><strong>{r.title}</strong>{r.read ? <span /> : <span className="badge badge--active">New</span>}<small className="tx__why">{r.body}</small><small className="tx__why" style={{ textAlign: 'left' }}>{at(r.at)}</small></Link></li>)}</ul>
      : <Empty text="No updates yet. When something happens on your card or with support, it shows here too." />}
    <Footer />
  </>);
}
