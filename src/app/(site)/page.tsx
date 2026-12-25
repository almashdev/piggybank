import Link from 'next/link';
import { Shell, TelegramButton, Faq } from '@/components/site';
import { STEPS, meta } from '@/features/site/content';
import { LeadForm } from '@/features/site/forms';
import { CardArt } from '@/features/site/hero/CardArt';
import { HeroStage, type HeroTier } from '@/features/site/hero/HeroStage';
import { ControlsDemo } from '@/features/site/ControlsDemo';
import { RewardsCalc, TopUpCalc } from '@/features/site/calc';
import { cap, conciergeExample, conciergePct, hours, howToGet, num, pad3, pct, usd } from '@/features/site/figures';
import { faqHome, placeNames } from '@/features/site/faq';
import { cardNode } from '@/features/site/schema';
import { publicSettings } from '@/server/public';
import { siteData } from '@/server/site-data';

export async function generateMetadata() {
  const d = await siteData();
  return meta({ title: 'PiggyBank: the crypto card in Telegram', rawTitle: true, path: '/', description: `A virtual or physical crypto card you get and manage in Telegram. ${d ? `${pct(d.fee_bps)} when you top up, and nothing when you pay. ` : ''}Points when you spend, and a person who replies.`, image: '/og?v=home' });
}
const STATUS = ['Everything is working', 'Something is slower than normal', 'Part of the service is down', 'Part of the service is down'];

export default async function Home() {
  const [d, s] = await Promise.all([siteData(), publicSettings()]);
  const faq = faqHome(d), ex = d ? conciergeExample(d) : null, cp = d ? conciergePct(d) : null, vaultNo = d?.vault.free[Math.floor(d.vault.free.length / 2)] ?? null;
  const tiers: HeroTier[] = (d?.tiers ?? []).map((t) => ({ key: t.key, name: t.name, serial: t.key === 'vault' && vaultNo ? pad3(vaultNo) : null, line: `${t.design}. ${howToGet(t)}.`,
    facts: [['Points per $1', num(t.rate)], ['Limit a day', usd(t.day_cents)], ['Virtual cards', String(t.virtual_max)], ['First reply', hours(t.support_hours)]] }));
  const head = <><h1>Crypto in. <br />Card out. <em>All in one chat.</em></h1></>;
  const cta = <>
    <p className="lead">Top up with the crypto you hold, then pay where cards are accepted. You get the card, watch the balance and reach a person in the same Telegram chat.</p>
    <div className="row"><TelegramButton from="/" label="Get the card" /><Link className="btn" href="/how-it-works">How it works</Link></div>
    {d && <ul className="hs-facts"><li><b>{pct(d.fee_bps)}</b> when you top up</li><li><b>$0</b> when you pay</li><li><b>{d.fx.replace(/\.$/, '')}</b> abroad</li></ul>}
  </>;
  return (
    <Shell path="/" faq={faq} ld={[cardNode(d)]} wide>
      <section className="hero2">
        {d && tiers.length > 0 ? <HeroStage tiers={tiers} feeBps={d.fee_bps} feeText={pct(d.fee_bps)} lockMin={d.lock_min} head={head} cta={cta} />
          : <div className="wrap hs"><div className="hs-head">{head}</div><div className="hs-cta">{cta}</div></div>}
      </section>

      {d && <section className="band"><div className="wrap">
        <div className="sec-head"><h2>See the whole cost before you send</h2><p>One fee, taken when you add money. After that, paying, a declined payment, a refund and a dispute are all $0. <Link href="/fees">Every fee on one page</Link></p></div>
        <TopUpCalc feeBps={d.fee_bps} lockMin={d.lock_min} assets={d.assets} />
        <p className="after">Hold another coin? <Link href="/crypto">Find your coin</Link> and see how to use it.</p>
      </div></section>}

      <section className="band"><div className="wrap">
        <div className="sec-head"><h2>From hello to paying, in three steps</h2></div>
        <ol className="steps3">{STEPS.map((x, i) => <li key={x.title}><span className="steps3-n">{i + 1}</span><h3>{x.title}</h3><p>{x.body}</p></li>)}</ol>
      </div></section>

      {d && <section className="band band--glow"><div className="wrap">
        <div className="sec-head"><h2>Three cards. The fee is the same on each.</h2><p>Spend your way up, or pay to skip ahead. What grows is your points, your limits and how fast a person replies. <Link href="/tiers">Compare every detail</Link></p></div>
        <div className="tier3">{d.tiers.map((t) => <article key={t.key} className="tier3-c">
          <span className="pc pc--still" aria-hidden="true"><span className="pc-body"><CardArt tier={t.key} name={t.name} serial={t.key === 'vault' && vaultNo ? pad3(vaultNo) : null} /></span></span>
          <h3>{t.name}</h3><p className="tier3-get">{howToGet(t)}</p>
          <ul className="ticks"><li><b>{num(t.rate)}</b> {t.rate === 1 ? 'point' : 'points'} per $1. {cap(t)}</li><li>Up to <b>{usd(t.day_cents)}</b> a day</li><li><b>{t.virtual_max}</b> virtual cards{t.disposable ? ', and single-use ones' : ''}</li><li>First reply within <b>{hours(t.support_hours)}</b></li></ul>
        </article>)}</div>
        <p className="after">Every account opens <Link href="/virtual-crypto-card">virtual cards</Link> for $0 and can order a <Link href="/physical-card">physical card</Link>. New to this? Read <Link href="/crypto-debit-card">how a crypto debit card works</Link> and <Link href="/non-kyc-crypto-card">what we ask for at sign-up</Link>.</p>
      </div></section>}

      <section className="band"><div className="wrap split">
        <div className="sec-head"><h2>You hold the switches</h2><p>Freeze a card in one tap. Set your own limits, turn off online payments, cash machines or foreign shops, and block a single shop that keeps charging you.</p>
          <ul className="ticks"><li>Virtual cards in seconds, each with its own limit</li><li>Single-use cards that end after one payment</li><li>A message for every payment, with the reason and the fix when one is declined</li></ul></div>
        <ControlsDemo />
      </div></section>

      {ex && cp !== null && <section className="band"><div className="wrap split split--flip">
        <div className="ticket" role="img" aria-label={`Example: a hotel stay with a public price of ${usd(ex.retail)} costs ${usd(ex.price)} through the concierge.`}><span className="ticket-tag">Example</span><p><b>Hotel, 3 nights</b><small>Two guests, breakfast included</small></p><dl><dt>Public price</dt><dd><s>{usd(ex.retail)}</s></dd><dt>Your price</dt><dd>{usd(ex.price)}</dd></dl><p className="ticket-foot">Nothing is charged until you accept.</p></div>
        <div className="sec-head"><h2>Ask for a hotel. Pay {cp}% less.</h2><p>The concierge is a person who books flights, hotels, cars, rides and subscriptions for you, aiming for {cp}% under the public price. You see one price first. Points go {d!.concierge_multiplier} times as far here.</p><p><Link href="/concierge">How the concierge works</Link></p></div>
      </div></section>}

      {d && <section className="band"><div className="wrap">
        <div className="sec-head"><h2>Points, with the fee left in</h2><p>Every settled purchase earns points worth {d.point_cents} cents each on your card. Set your own spending and see what is left after the top-up fee.</p></div>
        <RewardsCalc tiers={d.tiers} pointCents={d.point_cents} feeBps={d.fee_bps} />
        <p className="after"><Link href="/refer">Friends earn you a share of what they spend, too</Link></p>
      </div></section>}

      {d && <section className="band"><div className="wrap">
        <div className="sec-head"><h2>What we put in writing</h2><p>These are the same numbers our team works to. <Link href="/transparency">See how we did last month</Link></p></div>
        <dl className="vows">
          <div><dt><Link href="/status">{STATUS[d.status] ?? STATUS[1]}</Link></dt><dd>Card payments, top-ups and the bot are checked every minute.</dd></div>
          <div><dt>{hours(Math.min(...d.tiers.map((t) => t.support_hours)))} to {hours(Math.max(...d.tiers.map((t) => t.support_hours)))}</dt><dd>The first reply from a person, by tier.</dd></div>
          <div><dt>{d.dispute_days} days</dt><dd>To dispute a settled payment. Disputes are free, whatever the outcome.</dd></div>
          <div><dt>{d.wind_down_days} days, then {d.wind_down_months} months</dt><dd>Notice if the card program ever closed, and the time to take your balance out.</dd></div>
        </dl>
        {d.custody && <p className="after">{d.custody}</p>}
      </div></section>}

      <section className="band"><div className="wrap split split--top">
        <div className="sec-head"><h2>Before you start</h2><p>Short answers to the five things people ask first.</p><p><Link href="/faq">All questions</Link></p></div>
        <Faq items={faq} />
      </div></section>

      <section className="band band--end"><div className="wrap split split--top">
        <div className="sec-head"><h2>Say hello to the bot</h2><p>It shows each step, and a person is in the same chat when you want one.{d?.restricted.length ? ` The card is offered worldwide, except ${placeNames(d.restricted)}.` : ''}</p><div className="row"><TelegramButton from="/" label="Get the card" /></div>
          {s.games_on && <p className="after"><Link href="/play">{s.game_title || 'Play for a welcome prize'}</Link></p>}</div>
        <div className="card"><h3>Prefer email?</h3><p className="muted">Leave your address and a person will write back.</p><LeadForm form="home" path="/" /></div>
      </div></section>
    </Shell>
  );
}
