import { useState } from 'react';
import { Button, Card, Field, H2, P, Sheet, Row } from '@almash/kit/native-app/ui';
import { acct } from '../../account-api';
import { useNav } from '../../nav';
import { day, label, usd, type Physical } from '../../account';
import { CardFace, Choice, Hint, Page, PinField, Section, useRun } from './parts';

// Order a physical card: the address goes to the server over TLS and is sealed there; the team opens it only to ship the
// card, and it is deleted 90 days after delivery.
const region = (cc: string) => { try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(cc) ?? cc; } catch { return cc; } };
export function AccountCardsPhysical() {
  return <Page title="Order a physical card" load={() => acct.physical()}>{(d, reload) => <Body d={d} reload={reload} />}</Page>;
}
function Body({ d, reload }: { d: Physical; reload: () => Promise<void> }) {
  const nav = useNav();
  const [f, setF] = useState({ name: '', line1: '', line2: '', city: '', region: '', postal: '', country: '' });
  const [num, setNum] = useState(String(d.vault_free[0] ?? ''));
  const [pin, setPin] = useState('');
  const [pick, setPick] = useState(false);
  const [q, setQ] = useState('');
  const { busy, run, note } = useRun(reload);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  const list = d.countries.map((c) => [c, region(c)] as const).filter(([c, n]) => `${c} ${n}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <CardFace c={{ design: d.tier, colour: d.tier === 'piglet' ? 'pink' : 'black', nickname: 'Physical', last4: null, exp: null, status: 'pending_issue', kind: 'physical', vault_number: d.vault_number }} />
      <Card><H2>{`${label(d.tier)} card`}</H2><P>{`${d.design}. No number on the card: the details stay behind your PIN in the app.`}</P>
        <P>{d.fee_cents === 0 ? 'Free' : usd(d.fee_cents)}{d.fee_cents > 0 ? ` from your balance (${usd(d.balance_cents)})` : ''}</P></Card>
      {d.open ? (
        <Section title="On its way">
          <P>{`Your card is ${label(d.open.status)}, ordered ${day(d.open.at)}, to ${region(d.open.country)}.${d.open.tracking ? ` Tracking: ${d.open.tracking}.` : ''}`}</P>
          <Hint>You get a message at each step. Activate it in Cards when it arrives.</Hint>
          <Button title="Open cards" kind="quiet" onPress={nav.pop} />
        </Section>
      ) : (
        <Section title="Where should we send it?">
          <Field label="Name on the parcel" value={f.name} onChangeText={set('name')} autoComplete="name" maxLength={80} />
          <Field label="Street address" value={f.line1} onChangeText={set('line1')} autoComplete="address-line1" maxLength={120} />
          <Field label="Apartment, suite (optional)" value={f.line2} onChangeText={set('line2')} autoComplete="address-line2" maxLength={120} />
          <Field label="City" value={f.city} onChangeText={set('city')} maxLength={80} />
          <Field label="State or province (optional)" value={f.region} onChangeText={set('region')} maxLength={80} />
          <Field label="Postal code" value={f.postal} onChangeText={set('postal')} autoComplete="postal-code" autoCapitalize="characters" maxLength={20} />
          <Button title={f.country ? `Country: ${region(f.country)}` : 'Choose the country'} kind="quiet" onPress={() => setPick(true)} />
          {d.tier === 'vault' && !d.vault_number && d.vault_free.length > 0 ? <>
            <P>Your Vault number (engraved)</P>
            <Choice value={num} options={d.vault_free.slice(0, 12).map((n) => [String(n), `No. ${String(n).padStart(3, '0')}`] as [string, string])} onChange={setNum} />
            <Hint>{`${d.vault_free.length} numbers are free right now.`}</Hint></> : null}
          {d.vault_number ? <Hint>{`Your card is engraved with No. ${String(d.vault_number).padStart(3, '0')}.`}</Hint> : null}
          {d.fee_cents > 50000 ? <PinField value={pin} onChange={setPin} /> : null}
          <Hint>We seal your address as soon as you send it. The team opens it only to ship the card, and it is deleted 90 days after delivery.</Hint>
          <Button title={d.fee_cents === 0 ? 'Order my card' : `Order for ${usd(d.fee_cents)}`} busy={busy} onPress={() => run(() => acct.physicalOrder({ ...f, ...(d.tier === 'vault' && !d.vault_number && num ? { number: num } : {}), ...(pin ? { pin } : {}) }))} />
          {note}
        </Section>
      )}
      <Sheet open={pick} onClose={() => setPick(false)} title="Country">
        <Field label="Search" value={q} onChangeText={setQ} autoCorrect={false} />
        {list.slice(0, 8).map(([c, n]) => <Row key={c} title={n} onPress={() => { setF({ ...f, country: c }); setPick(false); }} />)}
      </Sheet>
    </>
  );
}
