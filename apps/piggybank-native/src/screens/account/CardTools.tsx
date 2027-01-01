import { typed } from '../../shared/sums';
import { useState } from 'react';
import { Button, Card, Field, Note, P } from '../../ui/ui';
import { DateField, PickField } from '../../ui/pickers';
import { acct } from '../../account-api';
import { useNav } from '../../nav';
import { pinOk, today, type CardJson, type Check } from '../../account';
import { Choice, Hint, PinField } from './parts';

/** "Will it work?": the check a real payment gets, before the person stands at the till. Nothing is written or charged. */
export function WillItWork({ cards, categories }: { cards: CardJson[]; categories: string[] }) {
  const nav = useNav();
  const [card, setCard] = useState(cards[0]?.id ?? '');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('');
  const [channel, setChannel] = useState('online');
  const [busy, setBusy] = useState(false);
  const [st, setSt] = useState<(Check & { error?: string }) | null>(null);
  const ask = async () => {
    const n = typed(amount);
    if (!(n > 0)) return setSt({ error: 'Enter the price in dollars.' });
    setBusy(true);
    const r = await acct.willItWork({ card, amount: String(n), category, channel });
    setBusy(false); setSt(r.ok ? r.data : { error: r.error });
  };
  const set = <V,>(f: (v: V) => void) => (v: V) => { f(v); setSt(null); };
  return (
    <Card>
      {cards.length > 1 ? <PickField label="Card" value={card} options={cards.map((c) => [c.id, c.label] as [string, string])} onChange={set(setCard)} /> : null}
      <Field label="Price in dollars" value={amount} onChangeText={set(setAmount)} keyboardType="decimal-pad" placeholder="49.99" maxLength={10} returnKeyType="done" onSubmitEditing={ask} />
      <PickField label="Kind of shop" value={category} options={[['', 'Any shop'], ...categories.map((x) => [x, x] as [string, string])]} onChange={set(setCategory)} />
      <Choice value={channel} options={[['online', 'Online'], ['pos', 'In a shop'], ['contactless', 'Contactless'], ['atm', 'Cash machine']]} onChange={set(setChannel)} />
      {st ? <Note kind={st.works ? 'ok' : 'warn'}>{st.error ?? st.say ?? ''}</Note> : null}
      <Button title="Check it" busy={busy} onPress={ask} />
      {st?.action === 'topup' ? <Button title="Top up" kind="quiet" onPress={() => nav.push('AccountTopup')} /> : null}
    </Card>
  );
}

/** A virtual card that works at one shop only: put the lock on (with an end date if wanted), or take it off with the PIN. */
export function LockForm({ c, busy, onLock }: { c: CardJson; busy: boolean; onLock: (p: Record<string, unknown>) => void }) {
  const [until, setUntil] = useState('');
  const [pin, setPin] = useState('');
  if (c.lock_on) return <>
    <P>{c.lock_merchant ? `This card only works at ${c.lock_merchant}.` : 'The next shop that takes a payment is the only one that works after that.'}</P>
    <PinField value={pin} onChange={setPin} />
    <Button title="Take the lock off" busy={busy} disabled={!pinOk(pin)} onPress={() => { setPin(''); onLock({ on: false, pin }); }} /></>;
  return <>
    <P>The next shop that takes a payment is the only one that works after that. Every other shop is declined.</P>
    <DateField label="Works until (optional)" value={until} min={today()} onChange={setUntil} />
    <Hint>You take the lock off here, with your PIN.</Hint>
    <Button title="Lock this card" busy={busy} onPress={() => onLock({ on: true, until })} /></>;
}
