import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/client';
import { call } from '@/lib/db/repo';
import { getHolder } from '@/server/account';
import { cancelRequestAction, fakePayAction, requestOfferAction } from '@/server/actions/concierge';

interface Offer { id: string; title: string; summary: string; business: string }
export interface Req { id: string; status: string; created_at: string; note: string | null; offer: string; business: string; amount: string | null; token: string | null; network: string | null; pay_amount: string | null; address: string | null; expires_at: string | null; confirmations: number | null; who: string | null }
const when = (iso: string | null) => (iso ? `${new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })} UTC` : '');

export default async function Page() {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  if (!h.terms_ok) redirect('/account');
  const [o, mine, st] = await Promise.all([call<{ offers: Offer[] }>('concierge_offers'), call<Req[]>('cg_my', { p_sid: h.sid }), call<{ on: boolean; mode: string }>('concierge_state')]);
  return (<>
    <p className="kicker">Concierge</p><h1>Offers for cardholders</h1>
    <p><Link href="/account">Back to your card</Link></p>
    {!st.on && <div className="card"><h2>Concierge opens soon</h2><p>Offers from partner businesses will be listed here.</p></div>}
    {mine.length > 0 && <><h2>Your requests</h2>{mine.map((r) => <div className="card" key={r.id} style={{ marginBottom: 12 }} data-testid={`req-${r.status}`}>
      <h3>{r.offer}</h3><p className="muted">{r.business} · {when(r.created_at)} · <span className={`badge badge--${r.status === 'paid' ? 'ok' : r.status === 'quoted' ? 'new' : 'off'}`}>{r.status}</span></p>
      {r.status === 'requested' && <p>Waiting for the business to answer with a price.</p>}
      {r.status === 'quoted' && <>
        <table className="facts"><tbody>
          <tr><th scope="row">Send exactly</th><td className="mono">{`${r.pay_amount} ${r.token}`}<small>The exact amount is how we match your payment. Do not round it.</small></td></tr>
          <tr><th scope="row">Network</th><td>{r.network}<small>{`Only ${r.token} on ${r.network}. Another network does not arrive.`}</small></td></tr>
          <tr><th scope="row">To this address</th><td className="mono" style={{ overflowWrap: 'anywhere' }}>{r.address}</td></tr>
          <tr><th scope="row">Before</th><td>{when(r.expires_at)}</td></tr>
          {r.confirmations !== null && <tr><th scope="row">Seen on the network</th><td>{`${r.confirmations} confirmations so far`}</td></tr>}
        </tbody></table>
        {st.mode === 'fake' && <ActionForm action={fakePayAction} submit="Send a test payment" className="inline" small><input type="hidden" name="request" value={r.id} /><span className="hint">Test chain: no real money moves.</span></ActionForm>}
      </>}
      {r.status === 'paid' && <p className="ok-note">Paid. The business has your order.</p>}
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
