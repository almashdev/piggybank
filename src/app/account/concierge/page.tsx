import { stop } from '@almash/kit/time';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/client';
import { call } from '@/lib/db/repo';
import { getHolder, hGet } from '@/server/account';
import { publicSettings } from '@/server/public';
import { answerAction, cancelRequestAction, fakePayAction, promoAction, requestOfferAction, reviewAction } from '@/server/actions/concierge';
import { ConciergePay, CopyButton } from '@/features/card/client';
import { Ask, Empty, Fold, Footer, Section } from '@/features/card/ui';
import { at, label, usd, networkName, routeName } from '@/features/card/format';
import { REQUEST_WORD } from '@/features/card/words';
import { CATS, details, STABLE, type Req } from '@/features/concierge/request';

export const metadata = { title: 'Concierge' };
interface Offer { id: string; title: string; summary: string; business: string }
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });

export default async function Page({ searchParams }: { searchParams: Promise<{ offer?: string }> }) {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  if (!h.terms_ok) redirect('/account');
  const [o, mine, st, pub, pts, home, sp] = await Promise.all([call<{ offers: Offer[] }>('concierge_offers'), call<Req[]>('cg_my', { p_sid: h.sid }), call<{ on: boolean; mode: string }>('concierge_state'), publicSettings(),
    hGet<{ available: number; min: number; point_cents: number; concierge_x: number; hold: string | null }>(h, 'rewards'), hGet<{ balance_cents: number }>(h, 'home'), searchParams]);
  const rev = pub.reviews_on === true, ro = h.view_as;
  return (<>
    <h1>Concierge</h1>
    <p className="lead">Partner businesses book it for you. Ask, get a price, then pay from your balance, with points or in crypto.</p>
    {!st.on && <Empty text="Concierge opens soon. Offers from partner businesses will be listed here." />}
    {mine.length > 0 && <Section title="Your requests">{mine.map((r) => { const more = details(r); return <article className={`panel${r.status === 'quoted' ? ' stage' : ''}`} key={r.id} data-row={r.id} data-testid={`req-${r.status}`}>
      <div className="between"><h3 style={{ margin: 0 }}>{r.offer}</h3><span className={`badge badge--${r.status === 'paid' ? 'ok' : r.status === 'quoted' ? 'new' : 'off'}`}>{r.status === 'quoted' && r.part_cents ? 'Part paid' : REQUEST_WORD[r.status] ?? label(r.status)}</span></div>
      <p className="muted">{r.business} · {at(r.created_at)}{more ? <><br />{more}</> : null}</p>{r.note && <p>{r.note}</p>}
      {r.asks?.filter((a) => a.answer).map((a) => <p className="muted" key={a.id}>{a.question}<br />You: {a.answer}</p>)}
      {r.status === 'declined' && r.decline_reason && <p>The business wrote: {r.decline_reason}</p>}
      {r.status === 'requested' && <>{r.asks?.some((a) => !a.answer) ? r.asks.filter((a) => !a.answer).map((a) => <div className="stage" key={a.id} style={{ padding: 14 }}><p><strong>{r.business} asks:</strong> {a.question}</p>{!ro && <ActionForm action={answerAction} submit="Send answer"><input type="hidden" name="request" value={r.id} />
          <div className="field"><label className="label" htmlFor={`an-${r.id}`}>Your answer</label><textarea className="input" id={`an-${r.id}`} name="text" required maxLength={1000} /><p className="hint">Never send a card number, a PIN or an identity document.</p></div></ActionForm>}</div>)
        : <p>Waiting for the business to answer with a price. We tell you when it is here.</p>}
        {r.promo_code ? <p className="ok-note">Code {r.promo_code} is on this request.</p> : !ro && <Fold title="Add a promo code"><ActionForm action={promoAction} submit="Add code" className="inline" quiet><input type="hidden" name="request" value={r.id} />
          <input className="input" name="code" aria-label="Promo code" placeholder="Promo code" required maxLength={20} autoCapitalize="characters" /></ActionForm></Fold>}</>}
      {r.status === 'quoted' && r.paid_from === 'hand' && <>
        <p className="ok-note">{r.part_cents ? `We recorded ${((r.part_cents ?? 0) / 100).toFixed(2)} ${r.token} of ${Number(r.amount).toFixed(2)} ${r.token}.` : 'The payment recorded for this order was taken back.'}</p>
        <p>{`${(Number(r.amount) - (r.part_cents ?? 0) / 100).toFixed(2)} ${r.token} is still due. Our team agrees with you how to pay the rest.`} <Link href="/account/support">Write to us</Link></p></>}
      {r.status === 'quoted' && r.paid_from !== 'hand' && <>
        <p className="big-n">{`${Number(r.amount).toFixed(2)} ${r.token}`}</p>
        {r.price && (Number(r.discount) > 0 || r.tax_label) && <p className="muted">Price {Number(r.price).toFixed(2)}{Number(r.discount) > 0 && `, discount ${r.promo_code ?? ''} -${Number(r.discount).toFixed(2)}`}{r.tax_label && `, ${r.tax_label} ${Number(r.tax_rate)}%${r.tax_included ? ' (included)' : ''} ${Number(r.tax_amount).toFixed(2)}`}</p>}
        <p>This price is held until {stop(at(r.expires_at))}</p>
        {r.confirmations !== null && <p className="ok-note">We see your transfer: {r.confirmations} confirmations so far.</p>}
        {!ro && r.confirmations === null && STABLE.includes(r.token ?? '') && <ConciergePay id={r.id} totalCents={Math.round(Number(r.amount) * 100)} balance={home.balance_cents} points={pts.hold ? 0 : pts.available} min={pts.min} pointCents={pts.point_cents} x={pts.concierge_x} />}
        <div style={{ marginTop: 16 }}><Fold title="Pay in crypto instead" open={!STABLE.includes(r.token ?? '')}><dl className="kv" translate="no">
          <dt>Send exactly</dt><dd><strong>{`${Number(r.pay_amount).toFixed(6)} ${r.token}`}</strong><small className="hint" style={{ display: 'block' }}>The exact amount is how we match your payment. Do not round it.</small></dd>
          <dt>Network</dt><dd>{networkName(r.network ?? '')}<small className="hint" style={{ display: 'block' }}>{`Only ${routeName(r.token ?? '', r.network ?? '')}. Another network does not arrive.`}</small></dd>
          <dt>To this address</dt><dd className="code">{r.address}</dd></dl>
          <div className="row"><CopyButton text={r.address ?? ''} label="Copy address" /><CopyButton text={Number(r.pay_amount).toFixed(6)} label="Copy amount" /></div>
          {st.mode === 'fake' && <div style={{ marginTop: 12 }}><ActionForm action={fakePayAction} submit="Send a test payment" className="inline" quiet><input type="hidden" name="request" value={r.id} /><span className="hint">Test chain: no real money moves.</span></ActionForm></div>}</Fold></div>
      </>}
      {r.status === 'paid' && <><p className="ok-note">Paid. The business has your order.{r.paid_from && !['crypto', 'hand'].includes(r.paid_from) && ` ${[r.paid_cents ? `${usd(r.paid_cents)} from your balance` : '', r.paid_points ? `${r.paid_points.toLocaleString('en-US')} points` : ''].filter(Boolean).join(' and ')}.`}</p>
        {r.invoice_id && <p><Link href={`/account/invoices/${r.invoice_id}`}>Open the invoice</Link></p>}
        {rev && (r.reviewed ? <p className="muted">Thank you for your review.</p> : !ro && <Fold title="Write a review">
          <ActionForm action={reviewAction} submit="Send review" quiet><input type="hidden" name="request" value={r.id} />
            <div className="field"><label className="label" htmlFor={`rt-${r.id}`}>Stars</label><select className="input" id={`rt-${r.id}`} name="rating" defaultValue="5">{[5, 4, 3, 2, 1].map((s) => <option key={s} value={s}>{s}</option>)}</select></div>
            <div className="field"><label className="label" htmlFor={`rb-${r.id}`}>How did it go? In your own words.</label><textarea className="input" id={`rb-${r.id}`} name="body" required minLength={10} maxLength={2000} /></div></ActionForm></Fold>)}</>}
      {!ro && ['paid', 'expired', 'cancelled', 'declined'].includes(r.status) && o.offers.some((x) => x.id === r.offer_id) && <div style={{ marginTop: 12 }}><Ask label="Order it again"><ActionForm action={requestOfferAction} submit="Ask for a new price"><input type="hidden" name="again" value={r.id} />
        <div className="two"><div className="field"><label className="label" htmlFor={`af-${r.id}`}>From (optional)</label><input className="input" id={`af-${r.id}`} name="from" type="date" min={today()} /></div><div className="field"><label className="label" htmlFor={`at-${r.id}`}>To (optional)</label><input className="input" id={`at-${r.id}`} name="to" type="date" min={today()} /></div></div>
        <p className="hint">Your note and budget are sent again.</p></ActionForm></Ask></div>}
      {!ro && (r.status === 'requested' || r.status === 'quoted' && r.paid_from !== 'hand') && r.confirmations === null && <div style={{ marginTop: 12 }}><ActionForm action={cancelRequestAction} submit="Cancel request" className="inline" quiet><input type="hidden" name="request" value={r.id} /></ActionForm></div>}
    </article>; })}</Section>}
    {st.on && <Section title="Offers">
      {o.offers.length === 0 ? <p className="muted">No offers right now.</p> : o.offers.map((x) => <article className="panel" key={x.id}>
        <h3 style={{ marginBottom: 0 }}>{x.title}</h3><p className="hint">{x.business}</p><p>{x.summary}</p>
        {/* the read-only view keeps the form, so the team sees what the cardholder sees; the database refuses the write */}
        <details className="ask" open={sp.offer === x.id}><summary className="btn btn--primary">Ask for this offer</summary><div className="ask__box"><ActionForm action={requestOfferAction} submit="Send my request"><input type="hidden" name="offer" value={x.id} />
          <div className="two"><div className="field"><label className="label" htmlFor={`c-${x.id}`}>Kind of service</label><select className="input" id={`c-${x.id}`} name="category" defaultValue=""><option value="">Not sure</option>{CATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
            <div className="field"><label className="label" htmlFor={`b-${x.id}`}>Budget in dollars (optional)</label><input className="input" id={`b-${x.id}`} name="budget" inputMode="decimal" pattern="[0-9]+(\.[0-9]{1,2})?" placeholder="500" /></div>
            <div className="field"><label className="label" htmlFor={`f-${x.id}`}>From (optional)</label><input className="input" id={`f-${x.id}`} name="from" type="date" min={today()} /></div>
            <div className="field"><label className="label" htmlFor={`t-${x.id}`}>To (optional)</label><input className="input" id={`t-${x.id}`} name="to" type="date" min={today()} /></div></div>
          <div className="field"><label className="label" htmlFor={`n-${x.id}`}>What the business should know (optional)</label><textarea className="input" id={`n-${x.id}`} name="note" maxLength={2000} placeholder="Two people, near the station" /></div></ActionForm></div></details>
      </article>)}</Section>}
    <Footer />
  </>);
}
