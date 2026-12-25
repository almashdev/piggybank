import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { ActionForm } from '@/components/client';
import { SkelCard } from '@/components/Skeleton';
import { getHolder, hGet, type Holder } from '@/server/account';
import { physicalAction } from '@/server/actions/card';
import { CardFace, Footer, PinField, Section } from '@/features/card/ui';
import { day, label, usd } from '@/features/card/format';

export const metadata = { title: 'Order a physical card' };
interface P { tier: string; design: string; fee_cents: number; balance_cents: number; countries: string[]; vault_number: number | null; vault_free: number[]; open: { status: string; country: string; tracking: string | null; at: string; card: string } | null }
const NAMES = new Intl.DisplayNames(['en'], { type: 'region' });
export default async function Page() {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  if (!h.terms_ok) redirect('/account');
  return (<><p><Link href="/account/cards">Back to your cards</Link></p><h1>Order a physical card</h1><Suspense fallback={<><SkelCard /><SkelCard /></>}><Body h={h} /></Suspense><Footer /></>);
}
async function Body({ h }: { h: Holder }) {
  const d = await hGet<P>(h, 'physical');
  const field = (name: string, l: string, auto: string, req = true, max = 120) => <div className="field"><label className="label" htmlFor={`a-${name}`}>{l}</label><input className="input" id={`a-${name}`} name={name} autoComplete={auto} required={req} maxLength={max} /></div>;
  return (<>
    <div className="cols">
      <CardFace c={{ design: d.tier, colour: d.tier === 'piglet' ? 'pink' : 'black', nickname: 'Physical', last4: null, exp: null, status: 'active', kind: 'physical', vault_number: d.vault_number }} />
      <div className="card"><h2>{label(d.tier)} card</h2><p>{d.design}. No number on the card: the details stay behind your PIN in the app.</p>
        <p><strong>{d.fee_cents === 0 ? 'Free' : usd(d.fee_cents)}</strong>{d.fee_cents > 0 && <span className="hint"> from your balance ({usd(d.balance_cents)})</span>}</p></div>
    </div>
    {d.open ? <Section title={d.open.status === 'shipped' ? 'On its way' : 'We are making your card'}><div className="card"><ol className="track" aria-label="Where your card is">{['Ordered', 'Sent', 'Yours'].map((x, i) => <li key={x} className={i === 0 || d.open!.status === 'shipped' && i === 1 ? 'is-on' : i === (d.open!.status === 'shipped' ? 2 : 1) ? 'is-now' : undefined}>{x}</li>)}</ol>
      <p>Ordered {day(d.open.at)}, to {NAMES.of(d.open.country) ?? d.open.country}.{d.open.tracking ? <> Tracking: <span className="code">{d.open.tracking}</span></> : ''}</p>
      <p className="hint">You get a message at each step. Activate it in <Link href="/account/cards">Cards</Link> when it arrives.</p></div></Section>
    : h.view_as ? <p className="muted">Read-only view: no order can be placed here.</p>
    : <Section title="Where should we send it?">
      <ActionForm action={physicalAction} submit={d.fee_cents === 0 ? 'Order my card' : `Order for ${usd(d.fee_cents)}`}>
        {field('name', 'Name on the parcel', 'name', true, 80)}
        {field('line1', 'Street address', 'address-line1')}
        {field('line2', 'Apartment, suite (optional)', 'address-line2', false)}
        {field('city', 'City', 'address-level2', true, 80)}
        {field('region', 'State or province (optional)', 'address-level1', false, 80)}
        {field('postal', 'Postal code', 'postal-code', true, 20)}
        <div className="field"><label className="label" htmlFor="a-country">Country</label><select className="input" id="a-country" name="country" autoComplete="country" required defaultValue="">
          <option value="" disabled>Choose</option>{d.countries.map((c) => <option key={c} value={c}>{NAMES.of(c) ?? c}</option>)}</select></div>
        {d.tier === 'vault' && !d.vault_number && d.vault_free.length > 0 && <div className="field"><label className="label" htmlFor="a-number">Your Vault number (engraved)</label>
          <select className="input" id="a-number" name="number" defaultValue={String(d.vault_free[0])}>{d.vault_free.map((n) => <option key={n} value={n}>No. {String(n).padStart(3, '0')}</option>)}</select>
          <p className="hint">{d.vault_free.length} numbers are free right now.</p></div>}
        {d.vault_number && <p className="hint">Your card is engraved with No. {String(d.vault_number).padStart(3, '0')}.</p>}
        {d.fee_cents > 50000 && <PinField id="a-pin" />}
        <p className="hint">We seal your address as soon as you send it. The team opens it only to ship the card, and it is deleted 90 days after delivery.</p>
      </ActionForm></Section>}
  </>);
}
