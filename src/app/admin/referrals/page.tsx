import { ActionForm } from '@/components/client';
import { Payouts } from '@/features/books/Payouts';
import { Badge, Do, Head, Table, Tabs, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';
import { ORIGIN } from '@/lib/site';
import { savePartner } from '@/server/actions/portal';

interface R { id: string; code: string; name: string; email: string | null; rate_pct: string; status: string; clicks: number; leads: number; accounts: number; orders: number; owed: Record<string, string>; paid: Record<string, string>;
  commissions: Array<{ id: number; at: string; base: string; amount: string; token: string; status: string; ref: string | null }> }
const P = '/admin/referrals';
const sums = (o: Record<string, string>) => Object.entries(o).map(([t, v]) => `${Number(v)} ${t}`).join(', ') || '0';
export default async function Page({ searchParams }: { searchParams: Promise<{ view?: string; until?: string }> }) {
  const sp = await searchParams, payouts = sp.view === 'payouts', rows = payouts ? [] : await read<R[]>('admin', 'referrals');
  return (<>
    <Head title="Referral partners" purpose="People and sites that send visitors through their own link." more="A partner earns their rate on each paid concierge order of a cardholder they sent. Each partner gets a private page with their numbers; its link is shown once when you add them. Switch the whole programme in Settings, Referrals." topics={['concierge', 'books']} />
    <Tabs base={P} name="view" value={payouts ? 'payouts' : 'partners'} options={[['partners', 'Partners'], ['payouts', 'Pay the partners']]} />
    {payouts ? <Payouts until={sp.until} /> : <>
    <section className="panel"><h2>Add a partner</h2><ActionForm action={savePartner} submit="Add partner" className="inline" small>
      <label className="fl"><span>Name</span><input className="input" name="name" required maxLength={80} /></label><label className="fl"><span>Link code (4 to 20 small letters or digits)</span><input className="input" name="code" placeholder="code for the link" required pattern="[a-z0-9]{4,20}" /></label>
      <label className="fl"><span>Email (optional)</span><input className="input" name="email" type="email" /></label><label className="fl"><span>Rate in percent</span><input className="input" name="rate_pct" type="number" step="0.01" min="0" max="50" required /></label></ActionForm></section>
    {rows.length === 0 && <p className="empty">No partners yet.</p>}
    {rows.map((r) => <section className="panel" key={r.id}><h2>{r.name} <Badge status={r.status === 'active' ? 'active' : 'off'} /></h2>
      <p className="mono">{ORIGIN}<wbr />/r/<wbr />{r.code}</p>
      <p>{Number(r.rate_pct)}% · {r.clicks} clicks · {r.leads} leads · {r.accounts} accounts · {r.orders} paid orders · owed {sums(r.owed)} · paid {sums(r.paid)}</p>
      <div className="row"><Do tier="admin" name="referral_partner_save" path={P} set={{ id: r.id }} submit="Save rate"><label className="fl"><span>Rate in percent</span><input className="input" name="n:rate_pct" type="number" step="0.01" min="0" max="50" defaultValue={Number(r.rate_pct)} required /></label></Do>
        <Do tier="admin" name="referral_partner_save" path={P} set={{ id: r.id, status: r.status === 'active' ? 'paused' : 'active' }} submit={r.status === 'active' ? 'Pause' : 'Open again'} />
        <ActionForm action={savePartner} submit="New private page link" className="inline" small><input type="hidden" name="id" value={r.id} /><input type="hidden" name="code" value={r.code} /></ActionForm></div>
      <Table rows={r.commissions} rowKey={(c) => String(c.id)} empty="No commission yet." cols={[{ label: 'When', cell: (c) => when(c.at) }, { label: 'Order value', cell: (c) => `${Number(c.base)} ${c.token}` }, { label: 'Commission', cell: (c) => `${Number(c.amount)} ${c.token}` },
        { label: 'Status', cell: (c) => (c.status === 'owed' ? <Do tier="admin" name="referral_commission_paid" path={P} set={{ id: c.id }} submit="Mark paid" done="Marked paid." confirm={`Send ${Number(c.amount)} ${c.token} to ${r.name} first, then note the transfer here.`}><label className="label">Transfer reference<input className="input" name="ref" required minLength={4} maxLength={120} placeholder="Transaction hash" /></label></Do> : <><Badge status="ok" />{c.ref && <small className="hint mono">{c.ref}</small>}</>) }]} />
    </section>)}</>}
  </>);
}
