import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { ActionForm } from '@/components/client';
import { SkelCard } from '@/components/Skeleton';
import { getHolder, hGet, type Holder } from '@/server/account';
import { cardAct, quoteAction, quoteConfirmAction } from '@/server/actions/card';
import { CopyButton, Countdown } from '@/features/card/client';
import { CardNav, Empty, Footer, Qr, Section } from '@/features/card/ui';
import { at, label, usd } from '@/features/card/format';

export const metadata = { title: 'Top up' };
interface Asset { id: string; symbol: string; network: string; network_label: string; decimals: number; min: string; confirmations: number; eta: string; maintenance: string | null }
interface Quote { id: string; asset: string; symbol: string; network: string; mode: string; purpose: string; send: string; rate: string; rate_source: string; gross_cents: number; fee_bps: number; fee_cents: number; net_cents: number; expires_at: string; status: string; address: string | null; warning: string }
interface Dep { id: string; symbol: string; network: string; amount: string; confirmations: number; needed: number; status: string; net_cents: number | null; fee_cents: number | null; at: string; eta: string }
interface Funding { fee_bps: number; lock_min: number; assets: Asset[]; quotes: Quote[]; deposits: Dep[] }

export default async function Page({ searchParams }: { searchParams: Promise<{ purpose?: string }> }) {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  if (!h.terms_ok) redirect('/account');
  const sp = await searchParams;
  return (<>
    <p className="kicker">Your account</p><h1>Top up with crypto</h1>
    <CardNav here="/account/topup" />
    <Suspense fallback={<SkelCard />}><Body h={h} purpose={sp.purpose === 'tier_truffle' || sp.purpose === 'tier_vault' ? sp.purpose : 'topup'} /></Suspense>
    <Footer />
  </>);
}

function QuoteBox({ q }: { q: Quote }) {
  return (<dl className="quote" aria-label="Your quote">
    <dt>You send</dt><dd>{q.send} {q.symbol} <small className="hint">on {q.network}</small></dd>
    <dt>Value</dt><dd>{usd(q.gross_cents)}</dd>
    <dt>Funding fee</dt><dd>{q.fee_bps / 100}% · -{usd(q.fee_cents)}</dd>
    <dt className="quote__total">Arrives on your card</dt><dd className="quote__total">{usd(q.net_cents)}</dd>
    <dt>Rate</dt><dd>1 {q.symbol} = {usd(Math.round(Number(q.rate) * 100))} <small className="hint">from {q.rate_source}</small></dd>
    <dt>Rate locked for</dt><dd><Countdown until={q.expires_at} ended="ran out: get a new quote" /></dd>
  </dl>);
}

async function Body({ h, purpose }: { h: Holder; purpose: string }) {
  const f = await hGet<Funding>(h, 'funding');
  const open = f.quotes.find((q) => q.status === 'open'), confirmed = f.quotes.find((q) => q.status === 'confirmed');
  return (<>
    <p className="lead">{`One fee: ${f.fee_bps / 100}% of each top-up, shown below before you send anything. No PiggyBank fees on spending, foreign purchases, declines, disputes or refunds. Your wallet pays its own network fee.`}</p>
    {confirmed?.address && <section className="card stage" aria-label="Deposit address">
      <h2>Send {confirmed.send} {confirmed.symbol}</h2>
      <QuoteBox q={confirmed} />
      <p className="alert" role="note">{confirmed.warning}</p>
      <Qr text={confirmed.address} />
      <p className="mono" style={{ overflowWrap: 'anywhere' }} translate="no">{confirmed.address}</p>
      <p className="row"><CopyButton text={confirmed.address} label="Copy address" /><CopyButton text={confirmed.send} label="Copy amount" /></p>
      <p className="hint">We message you when it is seen and again when it lands. {f.assets.find((a) => a.id === confirmed.asset)?.eta ?? ''} is usual. Sent after the lock ran out? It is credited at the rate when it arrives, and we ask you first if the rate moved against you by more than 2%.</p>
      {!h.view_as && <ActionForm action={cardAct} submit="Cancel this quote (only if you have not sent)" className="inline" small><input type="hidden" name="_op" value="quote_cancel" /><input type="hidden" name="_path" value="/account/topup" /><input type="hidden" name="id" value={confirmed.id} /></ActionForm>}
    </section>}
    {open && !confirmed && <section className="card stage" aria-label="Quote">
      <h2>Your quote</h2><QuoteBox q={open} />
      <p className="hint">Nothing is sent yet. Confirm to see the address.</p>
      {!h.view_as && <ActionForm action={quoteConfirmAction} guide="topup-confirm" submit={`Confirm · ${usd(open.net_cents)} to card`}><input type="hidden" name="id" value={open.id} /></ActionForm>}
    </section>}
    {!h.view_as && <Section title={purpose === 'topup' ? 'Get a quote' : `Pay for ${label(purpose.slice(5))} with crypto`}>
      {purpose !== 'topup' && <p className="muted">The tier price arrives on your card and pays for the tier at once. The {f.fee_bps / 100}% funding fee applies to crypto, as on every top-up, and is shown in the quote.</p>}
      <ActionForm action={quoteAction} submit="Show my quote" guide="topup-quote">
        <input type="hidden" name="purpose" value={purpose} />
        <div className="field"><label className="label" htmlFor="asset">Coin and network</label>
          <select className="input" id="asset" name="asset" data-guide="topup-asset" required>{f.assets.map((a) => <option key={a.id} value={a.id} disabled={!!a.maintenance}>{a.symbol} on {a.network_label}{a.maintenance ? ' (paused)' : ''} · from {a.min} {a.symbol}</option>)}</select></div>
        {purpose === 'topup' && <><div className="field"><label className="label" htmlFor="mode">I want to</label>
          <select className="input" id="mode" name="mode"><option value="target_usd">Get an exact dollar amount on my card</option><option value="send_amount">Send an exact amount of coin</option></select></div>
        <div className="field"><label className="label" htmlFor="amount">Amount (dollars on the card, or coins to send)</label><input className="input" id="amount" name="amount" inputMode="decimal" required pattern="[0-9]+(\.[0-9]{1,18})?" placeholder="100" /></div></>}
      </ActionForm>
    </Section>}
    <Section title="Your top-ups">
      {/* outside the table: a narrow cell has no room for the buttons and their answer */}
      {f.deposits.filter((d) => d.status === 'needs_ok').map((d) => <div key={d.id} className="card stage"><p><strong>{d.amount} {d.symbol} needs your choice.</strong> The rate moved after your quote ran out. Credit it at the rate now, or have it sent back.</p>
        {!h.view_as && <div className="row"><ActionForm action={cardAct} submit="Credit it" small><input type="hidden" name="_op" value="deposit_accept" /><input type="hidden" name="_path" value="/account/topup" /><input type="hidden" name="id" value={d.id} /></ActionForm>
          <ActionForm action={cardAct} submit="Send it back" small><input type="hidden" name="_op" value="deposit_refund" /><input type="hidden" name="_path" value="/account/topup" /><input type="hidden" name="id" value={d.id} /></ActionForm></div>}</div>)}
      {f.deposits.length ? <div className="scroll"><table className="tbl"><thead><tr><th scope="col">Seen</th><th scope="col">Sent</th><th scope="col">Status</th><th scope="col">On card</th></tr></thead><tbody>
        {f.deposits.map((d) => <tr key={d.id}><td>{at(d.at)}</td><td className="num">{d.amount} {d.symbol}<small className="hint"> {d.network}</small></td>
          <td>{d.status === 'confirming' || d.status === 'detected' ? `Confirming ${Math.min(d.confirmations, d.needed)}/${d.needed} · ${d.eta}` : d.status === 'held' ? 'On hold, safe. See Help and cases.' : d.status === 'dust' ? 'Below the minimum: waiting for more' : d.status === 'needs_ok' ? 'Your choice, above' : label(d.status)}</td>
          <td className="num">{d.net_cents ? `${usd(d.net_cents)} (fee ${usd(d.fee_cents)})` : ''}</td></tr>)}</tbody></table></div>
        : <Empty text="No top-ups yet. Pick a coin above: you see the exact amount that lands on your card before you send." />}
    </Section>
  </>);
}
