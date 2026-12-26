import { useState } from 'react';
import { Button, Card, Field, H2, P } from '../../ui/ui';
import { PickField } from '../../ui/pickers';
import { countryName } from '../../countries';
import { acct } from '../../account-api';
import { useNav } from '../../nav';
import { day, label, usd, type Physical } from '../../account';
import { CardFace, Choice, Hint, Kv, Page, PinField, Section, Steps, useRun } from './parts';
import { Acts } from '../../ui/readonly';

// Order a physical card: the address goes to the server over TLS and is sealed there; the team opens it only to ship the
// card, and it is deleted 90 days after delivery.

export function AccountCardsPhysical() {
  return <Page title="Order a physical card" load={() => acct.physical()}>{(d, reload) => <Body d={d} reload={reload} />}</Page>;
}
function Body({ d, reload }: { d: Physical; reload: () => Promise<void> }) {
  const nav = useNav();
  const [f, setF] = useState({ name: '', line1: '', line2: '', city: '', region: '', postal: '', country: '' });
  const [num, setNum] = useState(String(d.vault_free[0] ?? ''));
  const [pin, setPin] = useState('');
  const { busy, run, note } = useRun(reload);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  const list = d.countries.map((c) => [c, countryName(c)] as [string, string]).sort((a, b) => a[1].localeCompare(b[1]));
  return (
    <>
      <CardFace c={{ design: d.tier, colour: d.tier === 'piglet' ? 'pink' : 'black', nickname: 'Physical', last4: null, exp: null, status: 'active', kind: 'physical', vault_number: d.vault_number }} />
      <Card><H2>{`${label(d.tier)} card`}</H2><P>{`${d.design}. No number on the card: the details stay behind your PIN in the app.`}</P>
        <P>{d.fee_cents === 0 ? 'Free' : usd(d.fee_cents)}{d.fee_cents > 0 ? ` from your balance (${usd(d.balance_cents)})` : ''}</P></Card>
      {d.open ? (
        <Section title={d.open.status === 'shipped' ? 'On its way' : 'We are making your card'}>
          <Steps names={['Ordered', 'Sent', 'Yours']} at={d.open.status === 'shipped' ? 3 : 2} track />
          <Kv rows={[['Ordered on', day(d.open.at)], ['Going to', countryName(d.open.country)], ...(d.open.tracking ? [['Tracking', d.open.tracking] as [string, string]] : [])]} />
          <Hint>You get a message at each step. Activate it in Cards when it arrives.</Hint>
          <Button title="Open cards" kind="quiet" onPress={nav.pop} />
        </Section>
      ) : (
        <Acts><Section title="Where should we send it?">
          <Field label="Name on the parcel" value={f.name} onChangeText={set('name')} autoComplete="name" maxLength={80} />
          <Field label="Street address" value={f.line1} onChangeText={set('line1')} autoComplete="address-line1" maxLength={120} />
          <Field label="Apartment, suite (optional)" value={f.line2} onChangeText={set('line2')} autoComplete="address-line2" maxLength={120} />
          <Field label="City" value={f.city} onChangeText={set('city')} maxLength={80} />
          <Field label="State or province (optional)" value={f.region} onChangeText={set('region')} maxLength={80} />
          <Field label="Postal code" value={f.postal} onChangeText={set('postal')} autoComplete="postal-code" autoCapitalize="characters" maxLength={20} />
          <PickField label="Country" value={f.country} options={list} placeholder="Choose the country" onChange={set('country')} />
          {d.tier === 'vault' && !d.vault_number && d.vault_free.length > 0 ? <>
            <P>Your Vault number (engraved)</P>
            <Choice value={num} options={d.vault_free.slice(0, 12).map((n) => [String(n), `No. ${String(n).padStart(3, '0')}`] as [string, string])} onChange={setNum} />
            <Hint>{`${d.vault_free.length} numbers are free right now.`}</Hint></> : null}
          {d.vault_number ? <Hint>{`Your card is engraved with No. ${String(d.vault_number).padStart(3, '0')}.`}</Hint> : null}
          {d.fee_cents > 50000 ? <PinField value={pin} onChange={setPin} /> : null}
          <Hint>We seal your address as soon as you send it. The team opens it only to ship the card, and it is deleted 90 days after delivery.</Hint>
          <Button title={d.fee_cents === 0 ? 'Order my card' : `Order for ${usd(d.fee_cents)}`} busy={busy} onPress={() => run(() => acct.physicalOrder({ ...f, ...(d.tier === 'vault' && !d.vault_number && num ? { number: num } : {}), ...(pin ? { pin } : {}) }).finally(() => setPin('')))} />
          {note}
        </Section></Acts>
      )}
    </>
  );
}
