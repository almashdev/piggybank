import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { ActionForm } from '@/components/client';
import { SkelCard } from '@/components/Skeleton';
import { Celebrate } from '@/features/account/motion';
import { getHolder, hGet, type Holder } from '@/server/account';
import { cardAct, quoteAction, quoteConfirmAction } from '@/server/actions/card';
import { CopyButton, Countdown, Watch } from '@/features/card/client';
import { Empty, Fold, Footer, Op, Progress, Qr, Section } from '@/features/card/ui';
import { at, future, label, recent, usd } from '@/features/card/format';

export const metadata = { title: 'Top up' };
interface Asset { id: string; symbol: string; network: string; network_label: string; decimals: number; min: string; confirmations: number; eta: string; maintenance: string | null }
interface Quote { id: string; asset: string; symbol: string; network: string; mode: string; purpose: string; send: string; rate: string; rate_source: string; gross_cents: number; fee_bps: number; fee_cents: number; net_cents: number; expires_at: string; status: string; address: string | null; warning: string }
interface Dep { id: string; asset: string; symbol: string; network: string; amount: string; confirmations: number; needed: number; status: string; net_cents: number | null; fee_cents: number | null; at: string; eta: string }
interface Funding { fee_bps: number; lock_min: number; assets: Asset[]; quotes: Quote[]; deposits: Dep[] }
interface Tier { tier: string; tiers: Array<{ key: string; name: string; rank: number; price_cents: number | null }>; vault_free: number[]; vault_pref: number | null }
const P = '/account/topup';

export default async function Page({ searchParams }: { searchParams: Promise<{ purpose?: string }> }) {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  if (!h.terms_ok) redirect('/account');
  const sp = await searchParams;
  return (<>
    <h1>Top up with crypto</h1>
    <Suspense fallback={<SkelCard />}><Body h={h} want={sp.purpose === 'tier_truffle' || sp.purpose === 'tier_vault' ? sp.purpose : 'topup'} /></Suspense>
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
    <dt>Rate held for</dt><dd><Countdown until={q.expires_at} ended="ran out: get a new quote" /></dd>
  </dl>);
}
/** One transfer on its way, in three steps a person can follow. */
function Tracker({ d, ro }: { d: Dep; ro: boolean }) {
  const step = d.status === 'detected' ? 1 : 2, seen = Math.min(d.confirmations, d.needed);
  return (<section className="panel" aria-label={`Top-up of ${d.amount} ${d.symbol}`}>
    <h2>{d.amount} {d.symbol} is on its way</h2>
    <ol className="track">{['Seen', 'Confirming', 'On your card'].map((x, i) => <li key={x} className={i + 1 < step || (i === 0) ? 'is-on' : i + 1 === step ? 'is-now' : undefined}>{x}</li>)}</ol>
    {d.status === 'held' ? <p>It is on hold and safe. A person checks it. <Link href="/account/cases">See your case</Link></p>
      : d.status === 'needs_ok' ? <><p>The rate moved while it was on its way. Do you still want it on your card?</p>{!ro && <div className="row"><ActionForm action={cardAct} submit="Yes, credit it" className="inline"><Op op="deposit_accept" path={P} set={{ id: d.id }} /></ActionForm><ActionForm action={cardAct} submit="Send it back" className="inline" quiet><Op op="deposit_refund" path={P} set={{ id: d.id }} /></ActionForm></div>}</>
      : d.status === 'dust' ? <p>This is below the minimum for {d.symbol}. It is kept for you: send more to the same address and it is added up.</p>
      : <Progress value={seen} max={d.needed} text={`${seen} of ${d.needed} confirmations. It usually takes ${d.eta}. This page updates by itself.`} />}
  </section>);
}

async function Body({ h, want }: { h: Holder; want: string }) {
  const [f, tier] = await Promise.all([hGet<Funding>(h, 'funding'), want === 'topup' ? null : hGet<Tier>(h, 'tier')]);
  // paying for a tier the person already has (or a lower one) makes no sense: it is a plain top-up then
  const t = tier?.tiers.find((x) => `tier_${x.key}` === want), have = tier?.tiers.find((x) => x.key === tier.tier);
  const buy = t && have && t.rank > have.rank && t.price_cents ? t : null, purpose = buy ? want : 'topup';
  const open = f.quotes.filter((q) => q.status === 'open' && future(q.expires_at)), confirmed = f.quotes.filter((q) => q.status === 'confirmed' && q.address);
  const moving = f.deposits.filter((d) => ['detected', 'confirming', 'held', 'needs_ok', 'dust'].includes(d.status)), past = f.deposits.filter((d) => !moving.includes(d)), last = past.find((d) => d.status === 'credited');
  const again = last && f.assets.find((a) => a.id === last.asset && !a.maintenance), fee = `${f.fee_bps / 100}%`;
  return (<>
    <p className="lead">{`One fee: ${fee} of each top-up, shown before you send anything. Spending has no PiggyBank fees.`}</p>
    {last && recent(last.at, 1) && <Celebrate id={`topup:${last.id}`} />}
    {(moving.length > 0 || confirmed.length > 0) && <Watch />}
    {want !== 'topup' && !buy && t && <p className="alert is-info">You already have {have?.name}, so there is nothing to buy. You can top up as usual.</p>}
    {moving.map((d) => <Tracker key={d.id} d={d} ro={h.view_as} />)}
    {confirmed.map((q) => <section key={q.id} className="panel stage" aria-label="Deposit address">
      <h2>Send {q.send} {q.symbol}</h2>
      <QuoteBox q={q} />
      <p className="alert" role="note">{q.warning}</p>
      <div className="cols"><Qr text={q.address!} />
        <div><p className="code" translate="no">{q.address}</p>
          <p className="row"><CopyButton text={q.address!} label="Copy address" /><CopyButton text={q.send} label="Copy amount" /></p></div></div>
      <p className="hint" style={{ margin: '12px 0' }}>We message you when it is seen and again when it lands. It usually takes {f.assets.find((a) => a.id === q.asset)?.eta ?? 'a few minutes'}.</p>
      <p className="hint">If it arrives after the time ran out, it gets the rate of that moment, and we ask you first when the rate moved against you by more than 2%.</p>
      {!h.view_as && <ActionForm action={cardAct} submit="Cancel, I have not sent it" className="inline" quiet><Op op="quote_cancel" path={P} set={{ id: q.id }} /></ActionForm>}
    </section>)}
    {open.map((q, i) => <section key={q.id} className={`panel${confirmed.length || i ? '' : ' stage'}`} aria-label="Quote">
      <h2>{q.purpose === 'topup' ? 'Your quote' : `Your quote for ${label(q.purpose.slice(5))}`}</h2><QuoteBox q={q} />
      <p className="hint" style={{ marginBottom: 12 }}>Nothing is sent yet. Confirm to see the address.</p>
      {!h.view_as && <><ActionForm action={quoteConfirmAction} guide="topup-confirm" submit={`Confirm · ${usd(q.net_cents)} to card`}><input type="hidden" name="id" value={q.id} /></ActionForm>
        <div style={{ marginTop: 8 }}><ActionForm action={cardAct} submit="Not this one" className="inline" quiet><Op op="quote_cancel" path={P} set={{ id: q.id }} /></ActionForm></div></>}
    </section>)}
    {!h.view_as && <Section title={buy ? `Pay for ${buy.name} with crypto` : confirmed.length || open.length ? 'Get another quote' : 'Get a quote'}><div className="card">
      {buy && <p className="muted">{usd(buy.price_cents)} arrives on your card and pays for {buy.name} at once. The {fee} funding fee is added and shown in the quote.</p>}
      {!buy && again && !open.length && !confirmed.length && <div className="between" style={{ marginBottom: 20 }}><p style={{ margin: 0 }}>Same as last time: {last!.amount} {last!.symbol} on {last!.network}</p>
        <ActionForm action={quoteAction} submit="Quote it again" className="inline" quiet><input type="hidden" name="purpose" value="topup" /><input type="hidden" name="asset" value={again.id} /><input type="hidden" name="mode" value="send_amount" /><input type="hidden" name="amount" value={last!.amount} /></ActionForm></div>}
      <ActionForm action={quoteAction} submit="Show my quote" guide="topup-quote" quiet={confirmed.length + open.length > 0}>
        <input type="hidden" name="purpose" value={purpose} />
        <div className="field"><label className="label" htmlFor="asset">Coin and network</label>
          <select className="input" id="asset" name="asset" data-guide="topup-asset" required>{f.assets.map((a) => <option key={a.id} value={a.id} disabled={!!a.maintenance}>{a.symbol} on {a.network_label}{a.maintenance ? ' (paused)' : ''}</option>)}</select><p className="hint">{`Smallest top-up: ${[...new Map([...f.assets].filter((a) => !a.maintenance).sort((a, b) => Number(b.min) - Number(a.min)).map((a) => [a.symbol, `${a.min} ${a.symbol}`])).values()].join(', ')}.`}</p></div>
        {!buy && <div className="two"><div className="field"><label className="label" htmlFor="mode">I choose</label>
          <select className="input" id="mode" name="mode"><option value="target_usd">Dollars I get</option><option value="send_amount">Coins I send</option></select></div>
        <div className="field"><label className="label" htmlFor="amount">How much</label><input className="input" id="amount" name="amount" inputMode="decimal" required pattern="[0-9]+(\.[0-9]{1,18})?" placeholder="100" /></div></div>}
        {buy?.key === 'vault' && tier && <div className="field"><label className="label" htmlFor="vnum">Your Vault number</label><select className="input" id="vnum" name="number" defaultValue={tier.vault_pref ?? ''}><option value="">The next available one</option>{tier.vault_free.map((n) => <option key={n} value={n}>No. {String(n).padStart(3, '0')}</option>)}</select>
          <p className="hint">It is yours if it is still available when your payment lands.</p></div>}
      </ActionForm></div>
    </Section>}
    <Section title="Your top-ups">
      {past.length ? <ul className="tx">{past.map((d) => <li key={d.id}><div className="tx__row"><strong>{d.amount} {d.symbol}</strong><span className="money">{d.net_cents ? usd(d.net_cents) : ''}</span>
        <small>{at(d.at)} · {d.network}</small><small>{d.net_cents ? `(fee ${usd(d.fee_cents)})` : label(d.status)}</small></div></li>)}</ul>
        : <Empty text="No top-ups yet. Pick a coin above: you see the exact amount that lands on your card before you send." />}
    </Section>
    {!h.view_as && <Section title="Something went wrong?"><Fold title="I sent it on the wrong network">
      <p className="muted">Tell us what you sent. A person looks the transfer up and tells you if it can be brought back.</p>
      <ActionForm action={cardAct} submit="Open a case"><Op op="recovery_open" path={P} />
        <div className="two"><div className="field"><label className="label" htmlFor="r-coin">Coin</label><input className="input" id="r-coin" name="coin" required maxLength={20} placeholder="USDT" autoCapitalize="characters" /></div>
          <div className="field"><label className="label" htmlFor="r-net">Network you used</label><input className="input" id="r-net" name="network" required maxLength={40} placeholder="Polygon" /></div>
          <div className="field"><label className="label" htmlFor="r-amt">Amount</label><input className="input" id="r-amt" name="amount" required maxLength={40} inputMode="decimal" placeholder="100" /></div></div>
        <div className="field"><label className="label" htmlFor="r-tx">Transaction id from your wallet</label><input className="input" id="r-tx" name="tx_hash" required maxLength={140} autoComplete="off" autoCapitalize="none" spellCheck={false} /></div>
        <div className="field"><label className="label" htmlFor="r-note">Anything else (optional)</label><textarea className="input" id="r-note" name="note" maxLength={1000} /></div></ActionForm></Fold>
      <Fold title="It has not arrived yet"><p>A transfer shows here as soon as the network has it. Check in your wallet that it was sent, and on which network. Still nothing after an hour? <Link href="/account/cases">Message support</Link>.</p></Fold></Section>}
  </>);
}
