import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Field, H2, P } from '../../ui/ui';
import { PickField } from '../../ui/pickers';
import { Chip } from '../../ui/PullActions';
import { space } from '../../ui/theme';
import { countryName } from '../../countries';
import { NO_POSTAL, postalLook, postalProblem, regionOf, regionWord, townsLike, type Towns } from '../../address-help';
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
  // the towns of the chosen country, from our own server; what is typed is matched here and goes nowhere until the order is sent
  const [towns, setTowns] = useState<Towns | null>(null);
  useEffect(() => { let on = true; setTowns(null); if (f.country) void acct.towns(f.country).then((r) => { if (on && r.ok) setTowns(r.data); }); return () => { on = false; }; }, [f.country]);
  const bad = postalProblem(f.country, f.postal), [left, setLeft] = useState(false), none = NO_POSTAL.includes(f.country);
  const city = (v: string) => setF({ ...f, city: v, region: f.region || (regionOf(towns, v) ?? '') });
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
          <PickField label="Country" value={f.country} options={list} placeholder="Choose the country" onChange={set('country')} />
          <Field label="Name on the parcel" value={f.name} onChangeText={set('name')} autoComplete="name" textContentType="name" autoCapitalize="words" maxLength={80} />
          <Field label="Street address" value={f.line1} onChangeText={set('line1')} autoComplete="address-line1" textContentType="streetAddressLine1" autoCapitalize="words" maxLength={120} />
          <Field label="Apartment, suite (optional)" value={f.line2} onChangeText={set('line2')} autoComplete="address-line2" textContentType="streetAddressLine2" maxLength={120} />
          <Field label="City" value={f.city} onChangeText={city} autoComplete="postal-address-locality" textContentType="addressCity" autoCapitalize="words" maxLength={80} />
          {townsLike(towns, f.city).length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>{townsLike(towns, f.city).map(([c, r]) => <Chip key={`${c}|${r}`} label={r ? `${c}, ${r}` : c} onPress={() => setF({ ...f, city: c, region: r || f.region })} />)}</View> : null}
          <Field label={`${regionWord(f.country)} (optional)`} value={f.region} onChangeText={set('region')} autoComplete="postal-address-region" textContentType="addressState" autoCapitalize="words" maxLength={80} />
          <Field label={none ? 'Postal code (optional)' : 'Postal code'} value={f.postal} onChangeText={(v) => { setLeft(false); set('postal')(v); }} onBlur={() => setLeft(true)} error={left && bad ? bad : undefined} placeholder={postalLook(f.country) ?? undefined} autoComplete="postal-code" textContentType="postalCode" autoCapitalize="characters" maxLength={20} />
          {d.tier === 'vault' && !d.vault_number && d.vault_free.length > 0 ? <>
            <P>Your Vault number (engraved)</P>
            <Choice value={num} options={d.vault_free.slice(0, 12).map((n) => [String(n), `No. ${String(n).padStart(3, '0')}`] as [string, string])} onChange={setNum} />
            <Hint>{`${d.vault_free.length} numbers are available right now.`}</Hint></> : null}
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
