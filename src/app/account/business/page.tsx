import { numDate } from '@/lib/dates';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/client';
import { call } from '@/lib/db/repo';
import { getHolder } from '@/server/account';
import { bizDeclineAction, bizOfferAction, bizQuoteAction } from '@/server/actions/concierge';
import { details, type Req } from '@/features/concierge/request';
import { DataCheckPopup } from '@almash/kit/data-checks/popup';
import { readIssues } from '@almash/kit/data-checks';

interface Home { businesses: Array<{ id: string; slug: string; name: string; data_checks?: unknown }>; offers: Array<{ id: string; business_id: string; title: string; summary: string; active: boolean }>; requests: Req[]; routes: string[] }
export default async function Page() {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  const [d, inv] = await Promise.all([call<Home>('biz_home', { p_sid: h.sid }), call<Array<{ id: string; number: string; issued_at: string; buyer: string; description: string; total: string; token: string }>>('biz_invoices', { p_sid: h.sid })]);
  if (d.businesses.length === 0) return (<><p className="kicker">Business</p><h1>No business on this account</h1><p className="lead">This page is for partner businesses. Ask PiggyBank to add your email to your business.</p><p><Link href="/account">Back to your account</Link></p></>);
  return (<>
    <h1>{d.businesses.map((b) => b.name).join(', ')}</h1>
    <p className="muted">You see only your own business&apos;s offers and requests. Cardholder emails are masked.</p>
    {d.businesses.map((b) => <DataCheckPopup key={b.id} issues={readIssues(b.data_checks)} who={b.name} />)}
    <h2>Requests</h2>
    {d.requests.length === 0 && <p className="muted">No requests yet.</p>}
    {d.requests.map((r) => <div className="card" key={r.id} style={{ marginBottom: 12 }}>
      <h3>{r.offer}</h3><p className="muted">{`${r.who} · ${r.status === 'requested' ? 'waiting for your price' : r.status}${r.pay_amount ? ` · ${Number(r.pay_amount).toFixed(6)} ${r.token} on ${r.network}` : ''}`}</p>{details(r) && <p>{details(r)}</p>}{r.note && <p className="bubble">{r.note}</p>}
      {r.status === 'requested' && r.promo_code && <p className="hint">{`Promo code ${r.promo_code} is on this request: its discount comes off the price you enter.`}</p>}
      {r.status === 'requested' && (d.routes.length ? <div className="row">
        <ActionForm action={bizQuoteAction} submit="Send quote" className="inline" small><input type="hidden" name="request" value={r.id} />
          <input className="input" name="amount" type="number" step="0.01" min="0.01" aria-label="Price" placeholder="Price" required />
          <select className="input" name="route" aria-label="Token and network">{d.routes.map((x) => <option key={x} value={x}>{x.replace('/', ' on ')}</option>)}</select></ActionForm>
        <ActionForm action={bizDeclineAction} submit="Decline" className="inline" small><input type="hidden" name="request" value={r.id} /></ActionForm></div>
        : <p className="alert">No receiving address is set yet, so a quote cannot be sent. PiggyBank sets it.</p>)}
    </div>)}
    <h2 style={{ marginTop: 32 }}>Invoices</h2>
    {inv.length === 0 ? <p className="muted">An invoice is issued when an order is paid.</p> : <div className="scroll"><table className="tbl"><thead><tr><th scope="col">Number</th><th scope="col">Date</th><th scope="col">Buyer</th><th scope="col">For</th><th scope="col">Total</th></tr></thead>
      <tbody>{inv.map((i) => <tr key={i.id}><td>{i.number}</td><td>{numDate(i.issued_at)}</td><td>{i.buyer}</td><td>{i.description}</td><td>{`${Number(i.total).toFixed(2)} ${i.token}`}</td></tr>)}</tbody></table></div>}
    <h2 style={{ marginTop: 32 }}>Your offers</h2>
    {d.offers.map((o) => <div className="card" key={o.id} style={{ marginBottom: 12 }}><h3>{o.title}</h3><p>{o.summary}</p>
      <ActionForm action={bizOfferAction} submit={o.active ? 'Hide offer' : 'Show offer'} className="inline" small><input type="hidden" name="id" value={o.id} /><input type="hidden" name="active" value={String(!o.active)} /></ActionForm></div>)}
    <div className="card"><h3>New offer</h3><ActionForm action={bizOfferAction} submit="Add offer">
      {d.businesses.length > 1 ? <select className="input" name="business_id" aria-label="Business">{d.businesses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select> : <input type="hidden" name="business_id" value={d.businesses[0]!.id} />}
      <div className="field"><label className="label" htmlFor="o-title">Title</label><input className="input" id="o-title" name="title" required minLength={3} maxLength={100} /></div>
      <div className="field"><label className="label" htmlFor="o-sum">What the cardholder gets</label><textarea className="input" id="o-sum" name="summary" required minLength={10} maxLength={400} /></div></ActionForm></div>
    <p className="hint">Embed your offers: an iframe to /widget/{d.businesses[0]!.slug} works on the sites PiggyBank listed for you.</p>
  </>);
}
