import '@/styles/outside.css';
import { notFound } from 'next/navigation';
import { call } from '@/lib/db/repo';
import { sha256hex } from '@/lib/crypto/enc';
import { ORIGIN } from '@/lib/site';
import { ipHash } from '@/lib/server/session';

// A referral partner's own page, opened with the private link an Admin passed on (code and key). Read only: counts
// and commission, never a customer's name or address. A wrong key is a plain 404.
interface P { name: string; code: string; rate_pct: string; status: string; clicks: number; clicks_30: number; leads: number; accounts: number; orders: number; owed: Record<string, string>; paid: Record<string, string>;
  commissions: Array<{ id: number; at: string; base: string; rate_pct: string; amount: string; token: string; status: string; paid_at: string | null }> }
export const metadata = { title: 'PiggyBank partner page', robots: { index: false, follow: false }, referrer: 'no-referrer' as const };
export const dynamic = 'force-dynamic';
const sums = (o: Record<string, string>) => Object.entries(o).map(([t, v]) => `${Number(v)} ${t}`).join(', ') || '0';
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
export default async function Page({ params }: { params: Promise<{ code: string; key: string }> }) {
  const { code, key } = await params;
  if (!/^[a-z0-9]{4,20}$/.test(code) || !/^[A-Za-z0-9_-]{20,80}$/.test(key)) notFound();
  const p = await call<P | null>('ref_portal', { p_code: code, p_key_hash: sha256hex(key), p_ip_key: await ipHash() });
  if (!p) notFound();
  return (
    <main id="main" className="wrap narrow page desk">
      <p className="kicker">Partner page</p><h1>{p.name}</h1>
      <p className="lead">Your link: <span className="mono">{ORIGIN}/r/<wbr />{p.code}</span></p>
      <p className="muted">{p.status === 'active' ? `You earn ${Number(p.rate_pct)} percent of each paid concierge order of a cardholder who came through your link, on the price after any discount and before tax.` : 'Your link is paused right now. Write to us to open it again.'}</p>
      <table className="facts"><tbody>
        <tr><th scope="row">Clicks</th><td>{p.clicks}<small>{p.clicks_30} in the last 30 days</small></td></tr>
        <tr><th scope="row">People who wrote to us</th><td>{p.leads}</td></tr>
        <tr><th scope="row">Accounts opened</th><td>{p.accounts}</td></tr>
        <tr><th scope="row">Paid orders</th><td>{p.orders}</td></tr>
        <tr><th scope="row">Owed to you</th><td>{sums(p.owed)}</td></tr>
        <tr><th scope="row">Paid to you</th><td>{sums(p.paid)}</td></tr>
      </tbody></table>
      <h2 style={{ marginTop: 32 }}>Commission</h2>
      {p.commissions.length === 0 ? <p className="muted">Nothing yet.</p> : <div className="scroll"><table className="tbl partner-rows"><thead><tr><th scope="col">Date</th><th scope="col">Order value</th><th scope="col">Rate</th><th scope="col">Commission</th><th scope="col">Status</th></tr></thead>
        <tbody>{p.commissions.map((c) => <tr key={c.id}><td data-label="Date">{day(c.at)}</td><td data-label="Order value">{Number(c.base)} {c.token}</td><td data-label="Rate">{Number(c.rate_pct)}%</td><td data-label="Commission">{Number(c.amount)} {c.token}</td><td data-label="Status">{c.status === 'paid' ? `paid ${day(c.paid_at)}` : 'owed'}</td></tr>)}</tbody></table></div>}
      <p className="hint">Keep this page link private: anyone who has it can see these numbers. Ask us for a new link if it was shared by mistake.</p>
    </main>
  );
}
