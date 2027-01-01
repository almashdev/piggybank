import '@/styles/outside.css';
import { longDate } from '@/lib/dates';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/client';
import { call } from '@/lib/db/repo';
import { getHolder } from '@/server/account';
import { bizAskAction, bizDeclineAction, bizOfferAction, bizQuoteAction } from '@/server/actions/concierge';
import { salesByMonth } from '@/features/business/sales';
import { waited } from '@/features/portal/ui';
import { details, type Req } from '@/features/concierge/request';
import { routeName } from '@/features/card/format';
import { DataCheckPopup } from '@almash/kit/data-checks/popup';
import { readIssues } from '@almash/kit/data-checks';

interface Home { businesses: Array<{ id: string; slug: string; name: string; data_checks?: unknown }>; offers: Array<{ id: string; business_id: string; title: string; summary: string; active: boolean }>; requests: Req[]; routes: string[] }
export default async function Page() {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  const [d, inv] = await Promise.all([call<Home>('biz_home', { p_sid: h.sid }), call<Array<{ id: string; number: string; issued_at: string; buyer: string | null; description: string; total: string; token: string }>>('biz_invoices', { p_sid: h.sid })]);
  if (d.businesses.length === 0) return (<><p className="kicker">Business</p><h1>No business on this account</h1><p className="lead">This page is for partner businesses. Ask PiggyBank to add your email to your business.</p><p><Link href="/account">Back to your account</Link></p></>);
  const wait = d.requests.filter((r) => r.status === 'requested').sort((x, y) => x.created_at.localeCompare(y.created_at)), rest = d.requests.filter((r) => r.status !== 'requested'), sales = salesByMonth(inv);
  const one = (r: Req) => (<div className="card" key={r.id} style={{ marginBottom: 12 }}>
    <h3>{r.offer}</h3><p className="muted">{`${r.who ?? 'A cardholder'} · ${r.status === 'requested' ? `waiting ${waited(r.created_at)}` : `${r.status}, ${longDate(r.created_at)}`}${r.pay_amount ? ` · ${Number(r.pay_amount).toFixed(6)} ${routeName(r.token ?? '', r.network ?? '')}` : ''}`}</p>{details(r) && <p>{details(r)}</p>}{r.note && <p className="bubble">{r.note}</p>}
    {r.asks?.map((a) => <p className="bubble" key={a.id}>You asked: {a.question}<small>{a.answer ? `Answer: ${a.answer}` : 'No answer yet. We remind the person.'}</small></p>)}{r.decline_reason && <p className="hint">Your reason: {r.decline_reason}</p>}
    {r.status === 'requested' && r.promo_code && <p className="hint">{`Promo code ${r.promo_code} is on this request: its discount comes off the price you enter.`}</p>}
    {r.status === 'requested' && (d.routes.length ? <>
      <ActionForm action={bizQuoteAction} submit="Send quote" small><input type="hidden" name="request" value={r.id} />
        <div className="field"><label className="label" htmlFor={`a-${r.id}`}>Your price</label><input className="input" id={`a-${r.id}`} name="amount" type="number" step="0.01" min="0.01" inputMode="decimal" required /></div>
        <div className="field"><label className="label" htmlFor={`t-${r.id}`}>Paid in</label><select className="input" id={`t-${r.id}`} name="route">{d.routes.map((x) => <option key={x} value={x}>{routeName(...(x.split('/') as [string, string]))}</option>)}</select></div></ActionForm>
      {!r.asks?.some((a) => !a.answer) && (r.asks?.length ?? 0) < 3 && <details style={{ marginTop: 12 }}><summary className="btn btn--sm" style={{ display: 'inline-flex' }}>Ask a question</summary><div style={{ marginTop: 8 }}><ActionForm action={bizAskAction} submit="Send question" small><input type="hidden" name="request" value={r.id} />
        <div className="field"><label className="label" htmlFor={`q-${r.id}`}>What do you need to know?</label><textarea className="input" id={`q-${r.id}`} name="text" required minLength={5} maxLength={500} placeholder="How many people, and which dates?" /></div></ActionForm></div></details>}
      <details style={{ marginTop: 12 }}><summary className="btn btn--sm" style={{ display: 'inline-flex' }}>Decline</summary><div style={{ marginTop: 8 }}><p className="hint">The cardholder is told that you cannot take this request.</p><ActionForm action={bizDeclineAction} submit="Yes, decline" small><input type="hidden" name="request" value={r.id} />
        <div className="field"><label className="label" htmlFor={`d-${r.id}`}>Reason for the cardholder (optional)</label><input className="input" id={`d-${r.id}`} name="text" maxLength={200} placeholder="Full on those dates" /></div></ActionForm></div></details></>
      : <p className="alert">No receiving address is set yet, so a quote cannot be sent. PiggyBank sets it.</p>)}
  </div>);
  return (<div className="desk">
    <p className="kicker">Business</p><h1>{d.businesses.map((b) => b.name).join(', ')}</h1>
    <p className="muted">You see only your own business&apos;s offers and requests. Cardholder emails are masked. <Link href="/guide#business">How this page works</Link></p>
    {d.businesses.map((b) => <DataCheckPopup key={b.id} issues={readIssues(b.data_checks)} who={b.name} />)}
    <h2>Waiting for your price{wait.length ? ` (${wait.length})` : ''}</h2>
    {wait.length === 0 ? <p className="muted">Nobody is waiting. New requests show here, the longest wait first.</p> : wait.map(one)}
    <h2 style={{ marginTop: 32 }}>Sales</h2>
    {sales.length === 0 ? <p className="muted">Your months show here after the first paid order.</p> : <table className="facts"><tbody>{sales.map((m) => <tr key={m.month}><th scope="row">{m.label}</th><td>{m.totals}<small>{m.orders} paid {m.orders === 1 ? 'order' : 'orders'}</small></td></tr>)}</tbody></table>}
    {rest.length > 0 && <details className="fold" style={{ marginTop: 32 }}><summary>Earlier requests ({rest.length})</summary><div style={{ marginTop: 12 }}>{rest.map(one)}</div></details>}
    <h2 style={{ marginTop: 32 }}>Invoices</h2>
    {inv.length === 0 ? <p className="muted">An invoice is issued when an order is paid.</p> : inv.map((i) => <div className="card" key={i.id} style={{ marginBottom: 12 }}><h3>{i.number}</h3><p className="muted">{`${longDate(i.issued_at)} · ${i.buyer ?? 'A cardholder'} · ${i.description}`}</p><p><strong className="money">{`${Number(i.total).toFixed(2)} ${i.token}`}</strong></p><p><a className="btn btn--sm" href={`/account/business/invoice/${i.id}`} download>Download PDF<span className="sr"> of invoice {i.number}</span></a></p></div>)}
    <h2 style={{ marginTop: 32 }}>Your offers</h2>
    {d.offers.map((o) => <div className="card" key={o.id} style={{ marginBottom: 12 }}><h3>{o.title}{o.active ? '' : ' (hidden)'}</h3><p>{o.summary}</p>
      <details className="fold"><summary>Edit this offer</summary><ActionForm action={bizOfferAction} submit="Save offer"><input type="hidden" name="id" value={o.id} />
        <div className="field"><label className="label" htmlFor={`ot-${o.id}`}>Title</label><input className="input" id={`ot-${o.id}`} name="title" defaultValue={o.title} required minLength={3} maxLength={100} /></div>
        <div className="field"><label className="label" htmlFor={`os-${o.id}`}>What the cardholder gets</label><textarea className="input" id={`os-${o.id}`} name="summary" defaultValue={o.summary} required minLength={10} maxLength={400} /></div></ActionForm></details>
      <div style={{ marginTop: 12 }}><ActionForm action={bizOfferAction} submit={o.active ? 'Hide offer' : 'Show offer'} className="inline" small quiet><input type="hidden" name="id" value={o.id} /><input type="hidden" name="active" value={String(!o.active)} /></ActionForm></div></div>)}
    <div className="card"><h3>New offer</h3><ActionForm action={bizOfferAction} submit="Add offer">
      {d.businesses.length > 1 ? <select className="input" name="business_id" aria-label="Business">{d.businesses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select> : <input type="hidden" name="business_id" value={d.businesses[0]!.id} />}
      <div className="field"><label className="label" htmlFor="o-title">Title</label><input className="input" id="o-title" name="title" required minLength={3} maxLength={100} /></div>
      <div className="field"><label className="label" htmlFor="o-sum">What the cardholder gets</label><textarea className="input" id="o-sum" name="summary" required minLength={10} maxLength={400} /></div></ActionForm></div>
    <p className="hint">Embed your offers: an iframe to /widget/{d.businesses[0]!.slug} works on the sites PiggyBank listed for you.</p>
  </div>);
}
