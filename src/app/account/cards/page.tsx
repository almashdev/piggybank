import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { ActionForm } from '@/components/client';
import { SkelCard } from '@/components/Skeleton';
import { getHolder, hGet, type Holder } from '@/server/account';
import { cardAct } from '@/server/actions/card';
import { CardFace, CardNav, Empty, Footer, Money, Section, type CardJson } from '@/features/card/ui';
import { day, label, usd } from '@/features/card/format';

export const metadata = { title: 'Your cards' };
interface Cards { cards: CardJson[]; tier: { name: string; virtual_max: number; disposable: boolean; tx_usd: number; day_usd: number; month_usd: number }; pause_until: string | null; physical_usd: number }
const PRESETS: Array<[string, string, number[]]> = [['gambling', 'Gambling', [7995, 7800, 7801, 7802]], ['adult', 'Adult', [5967, 7273, 7841]], ['crypto', 'Crypto exchanges', [6051, 6211]], ['subscriptions', 'Subscriptions and digital', [5968, 4899, 5815, 5816, 5817, 5818]]];
const Hidden = ({ op, extra = {} }: { op: string; extra?: Record<string, string> }) => <><input type="hidden" name="_op" value={op} /><input type="hidden" name="_path" value="/account/cards" />{Object.entries(extra).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}</>;
const Pin = ({ id }: { id: string }) => <div className="field"><label className="label" htmlFor={id}>PIN (needed to unfreeze or raise a limit)</label><input className="input" id={id} name="pin" type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="off" /></div>;

export default async function Page() {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  if (!h.terms_ok) redirect('/account');
  return (<>
    <p className="kicker">Your account</p><h1>Cards</h1>
    <CardNav here="/account/cards" />
    <Suspense fallback={<><SkelCard /><SkelCard /></>}><CardsBody h={h} /></Suspense>
    <Footer />
  </>);
}

async function CardsBody({ h }: { h: Holder }) {
  const d = await hGet<Cards>(h, 'cards');
  const live = d.cards.filter((c) => c.status !== 'terminated');
  const virtuals = live.filter((c) => c.kind !== 'physical').length;
  const ro = h.view_as;
  return (<>
    {d.pause_until && <div className="card"><p>Your cards are paused until {day(d.pause_until)}. They wake up on their own then.</p>
      {!ro && <ActionForm action={cardAct} submit="End the pause now" className="stack"><Hidden op="pause_end" /><Pin id="pin-pause" /></ActionForm>}</div>}
    {!live.length && <Empty text="No cards yet. Your first virtual card is made as soon as you accept the terms." />}
    {live.map((c) => (
      <section key={c.id} id={c.id} className="panel" style={{ marginTop: 24 }}>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(16rem, 1fr))', gap: 16 }}>
          <CardFace c={c} />
          <div className="stack">
            <h2>{c.label}</h2>
            <p className="muted">{label(c.kind)} card · {label(c.status)}{c.frozen_by ? ` (by ${c.frozen_by === 'user' ? 'you' : c.frozen_by === 'pause' ? 'your pause' : c.frozen_by === 'lost' ? 'the lost card steps' : 'PiggyBank'})` : ''}</p>
            <p className="hint">Spent today <Money cents={c.spent_today} /> · this month <Money cents={c.spent_month} /></p>
            {!ro && c.status === 'active' && <ActionForm action={cardAct} submit="Freeze" className="inline" small><Hidden op="card_freeze" extra={{ card: c.id }} /></ActionForm>}
            {!ro && c.status === 'frozen' && ['user', 'lost'].includes(c.frozen_by ?? '') && <ActionForm action={cardAct} submit="Unfreeze" className="stack"><Hidden op="card_unfreeze" extra={{ card: c.id }} /><Pin id={`pin-u-${c.id}`} /></ActionForm>}
            {c.status !== 'pending_issue' && <p><Link className="btn btn--sm" href={`/account/cards/${c.id}/reveal`}>Show card details</Link></p>}
            <p className="hint">Apple Pay and Google Pay: coming soon.</p>
          </div>
        </div>
        {!ro && <details style={{ marginTop: 16 }}><summary>Limits</summary>
          <ActionForm action={cardAct} submit="Save limits"><Hidden op="card_limits" extra={{ card: c.id }} />
            <p className="hint">{d.tier.name} allows up to {usd(d.tier.tx_usd * 100)} a payment, {usd(d.tier.day_usd * 100)} a day and {usd(d.tier.month_usd * 100)} a month. Empty means the tier limit.</p>
            {([['per_tx_usd', 'Per payment (USD)', c.per_tx_usd], ['daily_usd', 'Per day (USD)', c.daily_usd], ['monthly_usd', 'Per month (USD)', c.monthly_usd]] as const).map(([k, l, v]) =>
              <div className="field" key={k}><label className="label" htmlFor={`${k}-${c.id}`}>{l}</label><input className="input" id={`${k}-${c.id}`} name={k} inputMode="decimal" defaultValue={v ?? ''} pattern="[0-9]+(\.[0-9]{1,2})?" /></div>)}
            <Pin id={`pin-l-${c.id}`} /></ActionForm></details>}
        {!ro && <details style={{ marginTop: 8 }}><summary>Where the card works</summary>
          <ActionForm action={cardAct} submit="Save"><Hidden op="card_controls" extra={{ card: c.id }} />
            {([['online', 'Online', c.online], ['in_store', 'In store', c.in_store], ['contactless', 'Contactless', c.contactless], ['atm', 'ATM', c.atm], ['foreign', 'Shops outside the US', c.foreign]] as const).map(([k, l, v]) =>
              <div className="field" key={k}><label className="label" htmlFor={`${k}-${c.id}`}>{l}</label><select className="input" id={`${k}-${c.id}`} name={`b:${k}`} defaultValue={String(v)}><option value="true">On</option><option value="false">Off</option></select></div>)}
          </ActionForm>
          <h3 style={{ marginTop: 16 }}>Blocked kinds of shop</h3>
          <div className="stack">{PRESETS.map(([k, l, mccs]) => { const on = mccs.every((m) => c.blocked_mccs.includes(m)); return (
            <ActionForm key={k} action={cardAct} submit={on ? `Allow ${l.toLowerCase()}` : `Block ${l.toLowerCase()}`} className="inline" small><Hidden op="card_controls" extra={{ card: c.id, preset: k }} /><input type="hidden" name="b:on" value={String(!on)} /></ActionForm>); })}</div>
          {c.blocked_merchants.length > 0 && <><h3 style={{ marginTop: 16 }}>Blocked merchants</h3>{c.blocked_merchants.map((m) => <ActionForm key={m} action={cardAct} submit={`Unblock ${m}`} className="inline" small><Hidden op="merchant_block" extra={{ merchant_id: m }} /><input type="hidden" name="b:on" value="false" /></ActionForm>)}</>}
        </details>}
        {!ro && <details style={{ marginTop: 8 }}><summary>Name and colour</summary>
          <ActionForm action={cardAct} submit="Save"><Hidden op="card_rename" extra={{ card: c.id }} />
            <div className="field"><label className="label" htmlFor={`nick-${c.id}`}>Name</label><input className="input" id={`nick-${c.id}`} name="nickname" defaultValue={c.nickname} maxLength={30} /></div>
            <div className="field"><label className="label" htmlFor={`col-${c.id}`}>Colour</label><select className="input" id={`col-${c.id}`} name="colour" defaultValue={c.colour}>{['pink', 'black', 'grey', 'white'].map((x) => <option key={x} value={x}>{label(x)}</option>)}</select></div></ActionForm></details>}
        {!ro && <details style={{ marginTop: 8 }}><summary>Lost it?</summary>
          <p className="hint">Freeze first: one tap, no PIN. Then either unfreeze when you find it, or end it for good and get a new virtual card at once.</p>
          {c.status === 'active' && <ActionForm action={cardAct} submit="Freeze now" className="inline" small><Hidden op="lost_freeze" extra={{ card: c.id, why: 'lost' }} /></ActionForm>}
          <ActionForm action={cardAct} submit="It is gone: end it and give me a new card" className="stack"><Hidden op="lost_gone" extra={{ card: c.id }} /><p className="hint">After this, check your recent payments and dispute any you do not know. A physical replacement costs {usd(d.physical_usd * 100)}: <Link href="/account/cards/physical">order one</Link>.</p></ActionForm>
        </details>}
        {!ro && c.kind !== 'physical' && <details style={{ marginTop: 8 }}><summary>End this card</summary>
          <ActionForm action={cardAct} submit="End this card for good"><Hidden op="card_delete" extra={{ card: c.id }} />
            <div className="field"><label className="label" htmlFor={`term-${c.id}`}>Type terminate to confirm</label><input className="input" id={`term-${c.id}`} name="confirm" required pattern="terminate" autoComplete="off" /></div></ActionForm></details>}
      </section>))}
    {!ro && <Section title="Physical card"><p>Your tier&apos;s numberless card, sent to you. <Link className="btn btn--sm" href="/account/cards/physical">Order a physical card</Link></p></Section>}
    {!ro && <Section title="New card">
      <p className="muted">{d.tier.name} includes {d.tier.virtual_max} virtual cards. You have {virtuals}.{d.tier.disposable ? ' Single-use cards end on their own after their first payment.' : ' Single-use cards come with Truffle and Vault.'}</p>
      <ActionForm action={cardAct} submit="Make the card"><Hidden op="card_new" />
        <div className="field"><label className="label" htmlFor="new-kind">Kind</label><select className="input" id="new-kind" name="kind"><option value="virtual">Virtual</option>{d.tier.disposable && <option value="disposable">Single-use</option>}</select></div>
        <div className="field"><label className="label" htmlFor="new-nick">Name</label><input className="input" id="new-nick" name="nickname" maxLength={30} placeholder="Online shopping" /></div></ActionForm>
    </Section>}
    {!ro && !d.pause_until && <Section title="Holiday pause">
      <p className="muted">Pause every card for 1 to 90 days. They wake up on their own.</p>
      <ActionForm action={cardAct} submit="Pause my cards"><Hidden op="pause_set" /><div className="field"><label className="label" htmlFor="pause-days">Days</label><input className="input" id="pause-days" name="n:days" inputMode="numeric" pattern="[0-9]{1,2}" required /></div></ActionForm>
    </Section>}
  </>);
}
