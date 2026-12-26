import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { ActionForm } from '@/components/client';
import { SkelCard } from '@/components/Skeleton';
import { getHolder, hGet, type Holder } from '@/server/account';
import { cardAct } from '@/server/actions/card';
import { Watch, WillItWork } from '@/features/card/client';
import { Ask, CardFace, Empty, Fold, Footer, Money, Op, PinField, Section, SwitchRow, type CardJson } from '@/features/card/ui';
import { day, label, usd } from '@/features/card/format';
import { cardWord } from '@/features/card/words';

export const metadata = { title: 'Your cards' };
interface Cards { cards: CardJson[]; tier: { name: string; virtual_max: number; disposable: boolean; tx_usd: number; day_usd: number; month_usd: number }; pause_until: string | null; physical_usd: number;
  restricted: boolean; wallet_notify: boolean; wallets_on: boolean; categories: string[]; pin_set: boolean; shipments: Record<string, { status: string; tracking: string | null }> }
const PRESETS: Array<[string, string, number[]]> = [['gambling', 'Gambling', [7995, 7800, 7801, 7802]], ['adult', 'Adult', [5967, 7273, 7841]], ['crypto', 'Crypto exchanges', [6051, 6211]], ['subscriptions', 'Subscriptions and digital', [5968, 4899, 5815, 5816, 5817, 5818]]];
const P = '/account/cards';
const BY: Record<string, string> = { user: 'you', pause: 'your pause', lost: 'the lost card steps', issuer: 'the card issuer' };
const HOW: Array<['online' | 'in_store' | 'contactless' | 'atm' | 'foreign', string]> = [['online', 'Online'], ['in_store', 'In shops'], ['contactless', 'Contactless'], ['atm', 'Cash machines'], ['foreign', 'Shops outside the US']];
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });

export default async function Page() {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  return (<>
    <h1>Cards</h1>
    {!h.terms_ok && <p className="alert is-info">The cardholder terms changed. You can freeze or end a card here. <Link href="/account">Accept the terms</Link> to use everything again.</p>}
    <Suspense fallback={<><SkelCard /><SkelCard /></>}><CardsBody h={h} /></Suspense>
    <Footer />
  </>);
}

async function CardsBody({ h }: { h: Holder }) {
  const d = await hGet<Cards>(h, 'cards');
  const live = d.cards.filter((c) => c.status !== 'terminated'), virtuals = live.filter((c) => c.kind !== 'physical').length;
  const ro = h.view_as, can = !ro && h.terms_ok, making = live.some((c) => c.status === 'pending_issue');
  return (<>
    {making && <Watch every={5} />}
    {d.restricted && <p className="alert" role="status">Your account has an open case, so cards stay frozen for now. Your balance is safe. <Link href="/account/cases">See what happens next</Link></p>}
    {d.pause_until && !d.restricted && <section className="panel stage"><h2>Paused until {day(d.pause_until)}</h2><p>Your cards wake up on their own then. Subscriptions you allowed keep working. <Link href="/account/subscriptions">Choose them</Link></p>
      {can && <Ask label="End the pause now"><ActionForm action={cardAct} submit="End the pause"><Op op="pause_end" path={P} /><PinField id="pin-pause" /></ActionForm></Ask>}</section>}
    {can && !d.pin_set && <p className="alert is-info">Set your 6-digit PIN first. You need it to see card details and to unfreeze. <Link href="/account/security">Set it now</Link></p>}
    {!live.length && <Empty text="No cards yet. Your first virtual card is made as soon as you accept the terms." />}
    {live.map((c) => <OneCard key={c.id} c={c} d={d} can={can} safe={!ro} />)}
    {can && live.some((c) => c.status === 'active') && <Section title="Will it work?" id="check"><div className="card"><p className="muted">Check a price before you pay. Nothing is charged.</p>
      <WillItWork categories={d.categories} cards={live.filter((c) => c.status === 'active' || c.status === 'frozen').map((c) => ({ id: c.id, label: c.label }))} /></div></Section>}
    {can && !d.pause_until && !d.restricted && <Section title="Make a new card" id="new"><div className="card">
      <p className="muted">{d.tier.name} includes {d.tier.virtual_max} virtual cards. You have {virtuals}.{d.tier.disposable ? ' A single-use card ends on its own after its first payment.' : ' Single-use cards come with Truffle and Vault.'}</p>
      <ActionForm action={cardAct} submit="Make the card"><Op op="card_new" path={P} />
        <div className="two">{d.tier.disposable && <div className="field"><label className="label" htmlFor="new-kind">Kind</label><select className="input" id="new-kind" name="kind"><option value="virtual">Virtual</option><option value="disposable">Single-use</option></select></div>}
          <div className="field"><label className="label" htmlFor="new-nick">Name</label><input className="input" id="new-nick" name="nickname" maxLength={30} placeholder="Online shopping" /></div></div>
        {!d.tier.disposable && <input type="hidden" name="kind" value="virtual" />}
        <Fold title="Lock it to one shop" note="Good for a subscription"><SwitchRow name="lock" title="Lock to the first shop" note="The first shop that takes a payment is the only one after that." on={false} />
          <div className="two"><div className="field"><label className="label" htmlFor="new-month">Most a month, in dollars (optional)</label><input className="input" id="new-month" name="monthly_usd" inputMode="decimal" pattern="[0-9]+(\.[0-9]{1,2})?" placeholder="20" /></div>
            <div className="field"><label className="label" htmlFor="new-until">Works until (optional)</label><input className="input" id="new-until" name="until" type="date" min={today()} /></div></div></Fold></ActionForm></div></Section>}
    {can && <Section title="Physical card"><div className="card between"><p style={{ margin: 0 }}>Your tier&apos;s numberless card, sent to you.</p><Link className="btn" href="/account/cards/physical">Order a physical card</Link></div></Section>}
    {can && <Section title="Apple Pay and Google Pay"><div className="card">{d.wallets_on ? <p>They are live. Open the card details to add your card to your phone.</p> : <ActionForm action={cardAct} submit={d.wallet_notify ? 'Stop telling me' : 'Tell me when they are ready'} className="between" quiet><p style={{ margin: 0 }}>{d.wallet_notify ? 'We tell you the day they are ready.' : 'Coming later. One message from us, on the day they work.'}</p><Op op="wallet_notify" path={P} set={{ on: !d.wallet_notify }} /></ActionForm>}</div></Section>}
    {can && !d.pause_until && live.length > 0 && <Section title="Holiday pause"><div className="card">
      <p className="muted">Pause every card for 1 to 90 days. They wake up on their own. <Link href="/account/subscriptions">Subscriptions you allow</Link> keep working.</p>
      <ActionForm action={cardAct} submit="Pause my cards" quiet><Op op="pause_set" path={P} /><div className="field"><label className="label" htmlFor="pause-days">Days</label><input className="input" id="pause-days" name="n:days" inputMode="numeric" pattern="[0-9]{1,2}" required style={{ maxWidth: '8rem' }} /></div></ActionForm></div></Section>}
  </>);
}

function OneCard({ c, d, can, safe }: { c: CardJson; d: Cards; can: boolean; safe: boolean }) {
  const ship = d.shipments[c.id], use = c.status === 'active' || c.status === 'frozen', to = (n: string) => `${n}-${c.id}`;
  const blocked = c.blocked_cats.length + c.blocked_names.length + PRESETS.filter(([, , m]) => m.every((x) => c.blocked_mccs.includes(x))).length;
  const act = (op: string, set = {}) => <Op op={op} path={P} set={{ card: c.id, ...set }} />;
  return (<section id={c.id} className="panel" aria-label={c.label}>
    <div className="cols">
      <CardFace c={c} />
      <div>
        <h2>{c.label}</h2>
        <p className="muted">{label(c.kind)} card · {cardWord(c.status, ship?.status)}{c.status === 'frozen' && c.frozen_by ? ` by ${BY[c.frozen_by] ?? 'PiggyBank'}` : ''}{c.lock_on ? ` · ${c.lock_merchant ? `Only works at ${c.lock_merchant}` : 'Locks to its first shop'}${c.lock_until ? ` until ${day(c.lock_until)}` : ''}` : ''}</p>
        {use && <p>Spent today <Money cents={c.spent_today} />, this month <Money cents={c.spent_month} /></p>}
        {c.status === 'pending_issue' && <p>Your card is being made. This takes a few seconds.</p>}
        {ship && !use && <p>{ship.status === 'shipped' || ship.status === 'delivered' ? 'Your card is on its way.' : 'We are making your card.'}{ship.tracking ? <> Tracking: <span className="code">{ship.tracking}</span></> : ''}</p>}
        <div className="row">
          {safe && c.status === 'active' && <ActionForm action={cardAct} submit="Freeze" className="inline" quiet>{act('card_freeze')}</ActionForm>}
          {can && use && <Link className="btn" href={`/account/cards/${c.id}/reveal`}>Show details</Link>}
        </div>
        {can && c.status === 'frozen' && ['user', 'lost'].includes(c.frozen_by ?? '') && <div style={{ marginTop: 12 }}><Ask label="Unfreeze" primary><ActionForm action={cardAct} submit="Unfreeze this card">{act('card_unfreeze')}<PinField id={to('pin-u')} /></ActionForm></Ask></div>}
      </div>
    </div>
    {can && ship && !use && ['shipped', 'delivered'].includes(ship.status) && <div className="ask__box stage" style={{ marginTop: 20 }}><h3>Is it in your hand?</h3>
      <ActionForm action={cardAct} submit="Activate my card">{act('card_activate')}<SwitchRow name="have_it" title="I hold the card" note="Only activate it once it has arrived." on={false} /><PinField id={to('pin-a')} /></ActionForm></div>}
    {can && use && <div style={{ marginTop: 20 }}>
      <Fold title="Limits"><ActionForm action={cardAct} submit="Save limits">{act('card_limits')}
        <p className="hint">{d.tier.name} allows up to {usd(d.tier.tx_usd * 100)} a payment, {usd(d.tier.day_usd * 100)} a day and {usd(d.tier.month_usd * 100)} a month. Empty means the tier limit.</p>
        <div className="two">{([['per_tx_usd', 'Per payment, $', c.per_tx_usd], ['daily_usd', 'Per day, $', c.daily_usd], ['monthly_usd', 'Per month, $', c.monthly_usd]] as const).map(([k, l, v]) =>
          <div className="field" key={k}><label className="label" htmlFor={to(k)}>{l}</label><input className="input" id={to(k)} name={k} inputMode="decimal" defaultValue={v ?? ''} pattern="[0-9]+(\.[0-9]{1,2})?" /></div>)}</div>
        <PinField id={to('pin-l')} label="PIN, to raise a limit" required={false} /></ActionForm></Fold>
      <Fold title="Where it works" note={HOW.every(([k]) => c[k]) ? 'Everywhere' : `Off: ${HOW.filter(([k]) => !c[k]).map(([, l]) => l.toLowerCase()).join(', ')}`}><ActionForm action={cardAct} submit="Save">{act('card_controls')}
        {HOW.map(([k, l]) => <SwitchRow key={k} name={k} title={l} on={c[k]} />)}</ActionForm></Fold>
      <Fold title="Blocked shops" note={blocked ? `${blocked} blocked` : 'Nothing blocked'}>
        <h3>Quick blocks</h3>
        <div className="chips-on">{PRESETS.map(([k, l, m]) => { const on = m.every((x) => c.blocked_mccs.includes(x)); return <ActionForm key={k} action={cardAct} submit={on ? `Allow ${l.toLowerCase()}` : `Block ${l.toLowerCase()}`} className="inline" quiet>{act('card_controls', { preset: k, on: !on })}</ActionForm>; })}</div>
        <h3 style={{ marginTop: 20 }}>Any kind of shop</h3>
        <ActionForm action={cardAct} submit="Block it" quiet>{act('card_category', { on: true })}<div className="field"><label className="label" htmlFor={to('cat')}>Kind of shop</label><select className="input" id={to('cat')} name="category" required defaultValue=""><option value="" disabled>Choose</option>{d.categories.filter((x) => !c.blocked_cats.includes(x)).map((x) => <option key={x} value={x}>{x}</option>)}</select></div></ActionForm>
        {(c.blocked_cats.length > 0 || c.blocked_names.length > 0) && <ul className="plain" style={{ marginTop: 12 }}>
          {c.blocked_cats.map((x) => <li key={x} className="between"><span>{x}</span><ActionForm action={cardAct} submit={`Allow ${x.toLowerCase()}`} className="inline" quiet>{act('card_category', { category: x, on: false })}</ActionForm></li>)}
          {c.blocked_names.map((m) => <li key={m.id} className="between"><span>{m.name}</span><ActionForm action={cardAct} submit={`Unblock ${m.name}`} className="inline" quiet>{act('merchant_block', { merchant_id: m.id, on: false })}</ActionForm></li>)}</ul>}
      </Fold>
      {c.kind === 'virtual' && <Fold title="Lock to one shop" note={c.lock_on ? c.lock_merchant ?? 'Waiting for the first shop' : 'Off'}>{c.lock_on
        ? <ActionForm action={cardAct} submit="Take the lock off" quiet>{act('card_lock', { on: false })}<PinField id={to('pin-k')} /></ActionForm>
        : <ActionForm action={cardAct} submit="Lock this card">{act('card_lock', { on: true })}<p className="muted">The next shop that takes a payment is the only one that works after that. Every other shop is declined.</p>
          <div className="field"><label className="label" htmlFor={to('until')}>Works until (optional)</label><input className="input" id={to('until')} name="until" type="date" min={today()} /></div></ActionForm>}</Fold>}
      <Fold title="Name and colour"><ActionForm action={cardAct} submit="Save">{act('card_rename')}<div className="two">
        <div className="field"><label className="label" htmlFor={to('nick')}>Name</label><input className="input" id={to('nick')} name="nickname" defaultValue={c.nickname} maxLength={30} /></div>
        <div className="field"><label className="label" htmlFor={to('col')}>Colour</label><select className="input" id={to('col')} name="colour" defaultValue={c.colour}>{['pink', 'black', 'grey', 'white'].map((x) => <option key={x} value={x}>{label(x)}</option>)}</select></div></div></ActionForm></Fold>
      {c.kind !== 'physical' && <Fold title="End this card"><ActionForm action={cardAct} submit="End this card for good" quiet>{act('card_delete')}
        <div className="field"><label className="label" htmlFor={to('term')}>Type terminate to confirm</label><input className="input" id={to('term')} name="confirm" required pattern="terminate" autoComplete="off" autoCapitalize="none" /></div></ActionForm></Fold>}
    </div>}
    {safe && c.status !== 'pending_issue' && <Fold title="Lost, stolen or damaged">
      <p className="muted">Not sure where it is? Freeze it first: one tap, no PIN. If it is gone, end it for good{d.restricted ? '.' : ' and get a new virtual card at once.'}</p>
      <ActionForm action={cardAct} submit={d.restricted ? 'End this card' : 'End it and give me a new card'} quiet>{act('lost_gone')}<div className="field"><label className="label" htmlFor={to('why')}>What happened</label><select className="input" id={to('why')} name="reason" defaultValue="lost"><option value="lost">I lost it</option><option value="stolen">It was stolen</option><option value="damaged">It is damaged</option></select></div></ActionForm>
      <p className="hint"><Link href={`/account/transactions?card=${c.id}`}>Check this card&apos;s payments</Link> and dispute any you do not know. A physical replacement costs {usd(d.physical_usd * 100)}: <Link href="/account/cards/physical">order one</Link>.</p></Fold>}
  </section>);
}
