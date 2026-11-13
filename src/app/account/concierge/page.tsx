import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/client';
import { call } from '@/lib/db/repo';
import { getHolder } from '@/server/account';
import { publicSettings } from '@/server/public';
import { cancelRequestAction, fakePayAction, promoAction, requestOfferAction, reviewAction } from '@/server/actions/concierge';

interface Offer { id: string; title: string; summary: string; business: string }
export interface Req { id: string; status: string; created_at: string; note: string | null; offer: string; business: string; amount: string | null; token: string | null; network: string | null; pay_amount: string | null; address: string | null; expires_at: string | null; confirmations: number | null; who: string | null;
  price: string | null; discount: string | null; promo_code: string | null; tax_label: string | null; tax_rate: string | null; tax_amount: string | null; tax_included: boolean | null; invoice_id: string | null; reviewed: boolean }
const when = (iso: string | null) => (iso ? `${new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })} UTC` : '');

export default async function Page() {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  if (!h.terms_ok) redirect('/account');
  const [o, mine, st, pub] = await Promise.all([call<{ offers: Offer[] }>('concierge_offers'), call<Req[]>('cg_my', { p_sid: h.sid }), call<{ on: boolean; mode: string }>('concierge_state'), publicSettings()]);
  const rev = pub.reviews_on === true;
  return (<>
    <p className="kicker">Concierge</p><h1>Offers for cardholders</h1>
    <p><Link href="/account">Back to your card</Link></p>
    {!st.on && <div className="card"><h2>Concierge opens soon</h2><p>Offers from partner businesses will be listed here.</p></div>}
    {mine.length > 0 && <><h2>Your requests</h2>{mine.map((r) => <div className="card" key={r.id} style={{ marginBottom: 12 }} data-testid={`req-${r.status}`}>
      <h3>{r.offer}</h3><p className="muted">{r.business} · {when(r.created_at)} · <span className={`badge badge--${r.status === 'paid' ? 'ok' : r.status === 'quoted' ? 'new' : 'off'}`}>{r.status}</span></p>
      {r.status === 'requested' && <><p>Waiting for the business to answer with a price.</p>
        {r.promo_code ? <p className="ok-note">Code {r.promo_code} is on this request.</p> : <ActionForm action={promoAction} submit="Add code" className="inline" small><input type="hidden" name="request" value={r.id} />
          <input className="input" name="code" aria-label="Promo code" placeholder="Promo code" required maxLength={20} /></ActionForm>}</>}
      {r.status === 'quoted' && <>
        <table className="facts"><tbody>
          {r.price && (Number(r.discount) > 0 || r.tax_label) && <tr><th scope="row">Price</th><td>{`${Number(r.price).toFixed(2)} ${r.token}`}
            {Number(r.discount) > 0 && <small>{`Discount ${r.promo_code ?? ''}: -${Number(r.discount).toFixed(2)}`}</small>}
            {r.tax_label && <small>{`${r.tax_label} ${Number(r.tax_rate)}%${r.tax_included ? ' (included)' : ''}: ${Number(r.tax_amount).toFixed(2)}`}</small>}</td></tr>}
          <tr><th scope="row">Send exactly</th><td className="mono">{`${r.pay_amount} ${r.token}`}<small>The exact amount is how we match your payment. Do not round it.</small></td></tr>
          <tr><th scope="row">Network</th><td>{r.network}<small>{`Only ${r.token} on ${r.network}. Another network does not arrive.`}</small></td></tr>
          <tr><th scope="row">To this address</th><td className="mono" style={{ overflowWrap: 'anywhere' }}>{r.address}</td></tr>
          <tr><th scope="row">Before</th><td>{when(r.expires_at)}</td></tr>
          {r.confirmations !== null && <tr><th scope="row">Seen on the network</th><td>{`${r.confirmations} confirmations so far`}</td></tr>}
        </tbody></table>
        {st.mode === 'fake' && <ActionForm action={fakePayAction} submit="Send a test payment" className="inline" small><input type="hidden" name="request" value={r.id} /><span className="hint">Test chain: no real money moves.</span></ActionForm>}
      </>}
      {r.status === 'paid' && <><p className="ok-note">Paid. The business has your order.</p>
        {r.invoice_id && <p><Link href={`/account/invoices/${r.invoice_id}`}>Open the invoice</Link></p>}
        {rev && (r.reviewed ? <p className="muted">Thank you for your review.</p> : !h.view_as && <details><summary>Write a review</summary>
          <ActionForm action={reviewAction} submit="Send review"><input type="hidden" name="request" value={r.id} />
            <div className="field"><label className="label" htmlFor={`rt-${r.id}`}>Stars</label><select className="input" id={`rt-${r.id}`} name="rating" defaultValue="5">{[5, 4, 3, 2, 1].map((s) => <option key={s} value={s}>{s}</option>)}</select></div>
            <div className="field"><label className="label" htmlFor={`rb-${r.id}`}>How did it go? In your own words.</label><textarea className="input" id={`rb-${r.id}`} name="body" required minLength={10} maxLength={2000} /></div></ActionForm></details>)}</>}
      {(r.status === 'requested' || r.status === 'quoted') && r.confirmations === null && <ActionForm action={cancelRequestAction} submit="Cancel request" className="inline" small><input type="hidden" name="request" value={r.id} /></ActionForm>}
    </div>)}</>}
    {st.on && <><h2 style={{ marginTop: 32 }}>Offers</h2>
      {o.offers.length === 0 ? <p className="muted">No offers right now.</p> : o.offers.map((x) => <div className="card" key={x.id} style={{ marginBottom: 12 }}>
        <h3>{x.title}</h3><p className="muted">{x.business}</p><p>{x.summary}</p>
        <ActionForm action={requestOfferAction} submit="Ask for this offer"><input type="hidden" name="offer" value={x.id} />
          <div className="field"><label className="label" htmlFor={`n-${x.id}`}>Anything the business should know (optional)</label><input className="input" id={`n-${x.id}`} name="note" maxLength={2000} /></div></ActionForm>
      </div>)}</>}
  </>);
}
