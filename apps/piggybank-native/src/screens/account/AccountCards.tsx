import { useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Field, H2, Note, P, Sheet } from '../../ui/ui';
import { space } from '../../ui/theme';
import { acct } from '../../account-api';
import { useNav } from '../../nav';
import type { Answer } from '@almash/kit/native-app/api-core';
import { PRESETS, day, label, made, pinOk, today, usd, type CardJson, type Cards } from '../../account';
import { DateField, PickField } from '../../ui/pickers';
import { CardFace, Choice, Hint, Page, PinField, Safety, Section, SwitchLine, useRun } from './parts';
import { cardWord } from '../../words';
import { LockForm, WillItWork } from './CardTools';
import { Acts, useReadOnly } from '../../ui/readonly';

// Cards: freeze and unfreeze, activate, limits, where the card works, blocked shops and kinds of shop, the lock to one shop, name
// and colour, lost card, end a card, "will it work", a new card, the holiday pause. The PIN goes only to the server, which asks the database to check it.
export function AccountCards({ focus, open }: { focus?: string; open?: 'limits' }) {
  return <Page title="Cards" keep="cards" load={() => acct.cards()}>{(d, reload) => <Body d={d} reload={reload} focus={focus} open={open} />}</Page>;
}
function Body({ d, reload, focus, open }: { d: Cards; reload: () => Promise<void>; focus?: string; open?: 'limits' }) {
  const ro = useReadOnly();
  const nav = useNav();
  const live = d.cards.filter((c) => c.status !== 'terminated');
  const virtuals = live.filter((c) => c.kind !== 'physical').length;
  const [kind, setKind] = useState('virtual');
  const [nick, setNick] = useState('');
  const [days, setDays] = useState('');
  const [pin, setPin] = useState('');
  const [lock, setLock] = useState({ on: false, monthly_usd: '', until: '' });
  const { busy, run, note } = useRun(async () => { setPin(''); setNick(''); setDays(''); setLock({ on: false, monthly_usd: '', until: '' }); await reload(); });
  const usable = live.filter((c) => c.status === 'active' || c.status === 'frozen');
  return (
    <>
      {d.restricted ? <><Note kind="warn">Your account has an open case, so cards stay frozen for now. Your balance is safe.</Note><Button title="See what happens next" kind="quiet" onPress={() => nav.push('AccountCases')} /></> : null}
      {d.pause_until && !d.restricted ? <Card><P>Your cards are paused until {day(d.pause_until)}. They wake up on their own then. Subscriptions you allowed keep working.</P><Button title="Choose the subscriptions" kind="quiet" onPress={() => nav.push('AccountSubscriptions')} /><PinField value={pin} onChange={setPin} label="PIN (needed to end the pause)" /><Button title="End the pause now" busy={busy} disabled={!pinOk(pin)} onPress={() => run(() => acct.act('pause_end', { pin }))} /></Card> : null}
      {!live.length ? <Hint>No cards yet. Your first virtual card is made as soon as you accept the terms.</Hint> : null}
      {[...live].sort((a, b) => (a.id === focus ? -1 : b.id === focus ? 1 : 0)).map((c) => <One key={c.id} c={c} d={d} reload={reload} first={c.id === focus ? open : undefined} />)}
      {!ro && usable.some((c) => c.status === 'active') ? <Section title="Will it work?"><Hint>Check a price before you pay. Nothing is charged.</Hint><WillItWork cards={usable} categories={d.categories} /></Section> : null}
      <Acts><Section title="Physical card">
        <Hint>Your tier's numberless card, sent to you.</Hint>
        <Button title="Order a physical card" kind="quiet" onPress={() => nav.push('AccountCardsPhysical')} />
      </Section></Acts>
      {ro || d.pause_until || d.restricted ? null : <Section title="New card">
        <Hint>{`${d.tier.name} includes ${d.tier.virtual_max} virtual cards. You have ${virtuals}.${d.tier.disposable ? ' Single-use cards end on their own after their first payment.' : ' Single-use cards come with Truffle and Vault.'}`}</Hint>
        {d.tier.disposable ? <Choice value={kind} options={[['virtual', 'Virtual'], ['disposable', 'Single-use']]} onChange={setKind} /> : null}
        <Field label="Name" value={nick} onChangeText={setNick} maxLength={30} placeholder="Online shopping" />
        {kind === 'virtual' ? <SwitchLine title="Lock it to one shop" detail="Good for a subscription. The first shop that takes a payment is the only one after that." on={lock.on} set={(on) => setLock({ ...lock, on })} /> : null}
        {kind === 'virtual' && lock.on ? <>
          <Field label="Most a month, in dollars (optional)" value={lock.monthly_usd} onChangeText={(t) => setLock({ ...lock, monthly_usd: t })} keyboardType="decimal-pad" placeholder="20" />
          <DateField label="Works until (optional)" value={lock.until} min={today()} onChange={(until) => setLock({ ...lock, until })} /></> : null}
        <Button title="Make the card" busy={busy} onPress={() => run(() => acct.act('card_new', { kind, nickname: nick, ...(kind === 'virtual' && lock.on ? { lock: true, monthly_usd: lock.monthly_usd, until: lock.until } : {}) }))} />
      </Section>}
      {!ro && !d.pause_until && live.length ? (
        <Section title="Holiday pause">
          <Hint>Pause every card for 1 to 90 days. They wake up on their own, and subscriptions you allow keep working.</Hint>
          <Field label="Days" value={days} onChangeText={setDays} keyboardType="number-pad" maxLength={2} />
          <Button title="Pause my cards" busy={busy} onPress={() => run(() => acct.act('pause_set', { days: Number(days) }))} />
        </Section>
      ) : null}
      {note}
      <Safety />
    </>
  );
}
type Tool = 'limits' | 'where' | 'blocks' | 'lock' | 'name' | 'lost' | 'end';
function One({ c, d, reload, first }: { c: CardJson; d: Cards; reload: () => Promise<void>; first?: 'limits' }) {
  const ro = useReadOnly();
  const nav = useNav();
  const [pin, setPin] = useState('');
  const [limits, setLimits] = useState({ per_tx_usd: String(c.per_tx_usd ?? ''), daily_usd: String(c.daily_usd ?? ''), monthly_usd: String(c.monthly_usd ?? '') });
  const [ctl, setCtl] = useState({ online: c.online, in_store: c.in_store, contactless: c.contactless, atm: c.atm, foreign: c.foreign });
  const [nick, setNick] = useState(c.nickname);
  const [colour, setColour] = useState(c.colour);
  const [sheet, setSheet] = useState<null | Tool>(first ?? null);
  const [held, setHeld] = useState(false);
  const [cat, setCat] = useState('');
  const [why, setWhy] = useState('lost');
  const [confirm, setConfirm] = useState('');
  const { busy, run, note, setMsg } = useRun(async () => { setSheet(null); setPin(''); setConfirm(''); setCat(''); setHeld(false); await reload(); });
  const wait = !made(c.status), ship = d.shipments[c.id], arrived = wait && !!ship && ['shipped', 'delivered'].includes(ship.status);
  const act = (op: string, p: Record<string, unknown> = {}) => run(() => acct.act(op, { card: c.id, ...p }));
  const blocked = c.blocked_cats.length + c.blocked_names.length + PRESETS.filter(([, , m]) => m.every((x) => c.blocked_mccs.includes(x))).length;
  const pinRun = (fn: () => Promise<Answer<{ say?: string }>>) => run(async () => { const r = await fn(); if (!r.ok) setPin(''); return r; });
  const show = (s: Tool) => { setPin(''); setMsg(null); setSheet(s); };
  const by = c.frozen_by ? ` (by ${c.frozen_by === 'user' ? 'you' : c.frozen_by === 'pause' ? 'your pause' : c.frozen_by === 'lost' ? 'the lost card steps' : 'PiggyBank'})` : '';
  const WHERE: Array<[keyof typeof ctl, string]> = [['online', 'Online'], ['in_store', 'In store'], ['contactless', 'Contactless'], ['atm', 'ATM'], ['foreign', 'Shops outside the US']];
  return (
    <Card>
      <CardFace c={{ ...c, ship: ship?.status }} />
      <H2>{c.label}</H2>
      <Hint>{`${label(c.kind)} card · ${cardWord(c.status, ship?.status)}${by}${c.lock_on ? ` · ${c.lock_merchant ? `Only works at ${c.lock_merchant}` : 'Locks to its first shop'}${c.lock_until ? ` until ${day(c.lock_until)}` : ''}` : ''}`}</Hint>
      <Hint>Spent today {usd(c.spent_today)} · this month {usd(c.spent_month)}</Hint>
      {c.status === 'active' ? <Button title="Freeze" kind="quiet" busy={busy} onPress={() => run(() => acct.act('card_freeze', { card: c.id }))} /> : null}
      {c.status === 'frozen' && ['user', 'lost'].includes(c.frozen_by ?? '') ? <><PinField value={pin} onChange={setPin} label="PIN (needed to unfreeze)" /><Button title="Unfreeze" busy={busy} disabled={!pinOk(pin)} onPress={() => pinRun(() => acct.act('card_unfreeze', { card: c.id, pin }))} /></> : null}
      {!wait && !ro ? <Button title="Show card details" onPress={() => nav.push('AccountCardsItemReveal', { id: c.id })} /> : null}
      {arrived && !ro ? <View style={{ gap: space.s }}><P>Is it in your hand?</P>
        <SwitchLine title="I hold the card" detail="Only activate it once it has arrived." on={held} set={setHeld} /><PinField value={pin} onChange={setPin} />
        <Button title="Activate my card" busy={busy} disabled={!held || !pinOk(pin)} onPress={() => pinRun(() => acct.act('card_activate', { card: c.id, have_it: true, pin }))} /></View> : null}
      {wait ? <Hint>{c.kind !== 'physical' ? 'Your card is being made. This takes a few seconds.' : `${arrived ? 'Your card is on its way.' : 'We are making your card. You activate it here once it arrives.'}${ship?.tracking ? ` Tracking: ${ship.tracking}` : ''}`}</Hint> : ro ? null : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
        <Button title="Limits" kind="quiet" onPress={() => show('limits')} />
        <Button title="Where it works" kind="quiet" onPress={() => show('where')} />
        <Button title={blocked ? `Blocked shops (${blocked})` : 'Blocked shops'} kind="quiet" onPress={() => show('blocks')} />
        {c.kind === 'virtual' ? <Button title={c.lock_on ? 'Lock: on' : 'Lock to one shop'} kind="quiet" onPress={() => show('lock')} /> : null}
        <Button title="Name and colour" kind="quiet" onPress={() => show('name')} />
        <Button title="Lost it?" kind="quiet" onPress={() => show('lost')} />
        {c.kind !== 'physical' ? <Button title="End this card" kind="quiet" onPress={() => show('end')} /> : null}
      </View>}
      {note}
      <Sheet open={sheet === 'limits'} onClose={() => setSheet(null)} title="Limits">
        <Hint>{`${d.tier.name} allows up to ${usd(d.tier.tx_usd * 100)} a payment, ${usd(d.tier.day_usd * 100)} a day and ${usd(d.tier.month_usd * 100)} a month. Empty means the tier limit.`}</Hint>
        <Field label="Per payment (USD)" value={limits.per_tx_usd} onChangeText={(v) => setLimits({ ...limits, per_tx_usd: v })} keyboardType="decimal-pad" />
        <Field label="Per day (USD)" value={limits.daily_usd} onChangeText={(v) => setLimits({ ...limits, daily_usd: v })} keyboardType="decimal-pad" />
        <Field label="Per month (USD)" value={limits.monthly_usd} onChangeText={(v) => setLimits({ ...limits, monthly_usd: v })} keyboardType="decimal-pad" />
        <PinField value={pin} onChange={setPin} label="PIN (needed to raise a limit)" />
        <Button title="Save limits" busy={busy} onPress={() => pinRun(() => acct.act('card_limits', { card: c.id, ...limits, pin }))} />
        {note}
      </Sheet>
      <Sheet open={sheet === 'where'} onClose={() => setSheet(null)} title="Where the card works">
        {WHERE.map(([k, l]) => <SwitchLine key={k} title={l} on={ctl[k]} set={(v) => setCtl({ ...ctl, [k]: v })} />)}
        <Button title="Save" busy={busy} onPress={() => act('card_controls', ctl)} />
        {note}
      </Sheet>
      <Sheet open={sheet === 'blocks'} onClose={() => setSheet(null)} title="Blocked shops">
        <H2>Quick blocks</H2>
        {PRESETS.filter(([, l]) => !c.blocked_cats.includes(l)).map(([k, l, mccs]) => { const on = mccs.every((m) => c.blocked_mccs.includes(m)); return <Button key={k} kind="quiet" title={on ? `Allow ${l.toLowerCase()}` : `Block ${l.toLowerCase()}`} busy={busy} onPress={() => act('card_controls', { preset: k, on: !on })} />; })}
        <H2>Any kind of shop</H2>
        <PickField label="Kind of shop" value={cat} options={d.categories.filter((x) => !c.blocked_cats.includes(x)).map((x) => [x, x] as [string, string])} onChange={setCat} />
        <Button title="Block it" busy={busy} disabled={!cat} onPress={() => act('card_category', { category: cat, on: true })} />
        {blocked ? <><H2>Blocked now</H2>
          {c.blocked_cats.map((x) => <Button key={x} kind="quiet" title={`Allow ${x.toLowerCase()}`} busy={busy} onPress={() => act('card_category', { category: x, on: false })} />)}
          {c.blocked_names.map((m) => <Button key={m.id} kind="quiet" title={`Unblock ${m.name}`} busy={busy} onPress={() => act('merchant_block', { merchant_id: m.id, on: false })} />)}</> : <Hint>Nothing is blocked on this card.</Hint>}
        {note}
      </Sheet>
      <Sheet open={sheet === 'lock'} onClose={() => setSheet(null)} title="Lock to one shop"><LockForm c={c} busy={busy} onLock={(p) => pinRun(() => acct.act('card_lock', { card: c.id, ...p }))} />{note}</Sheet>
      <Sheet open={sheet === 'name'} onClose={() => setSheet(null)} title="Name and colour">
        <Field label="Name" value={nick} onChangeText={setNick} maxLength={30} />
        <Choice value={colour} options={['pink', 'black', 'grey', 'white'].map((x) => [x, label(x)] as [string, string])} onChange={setColour} />
        <CardFace c={{ ...c, nickname: nick || c.nickname, colour }} />
        <Button title="Save" busy={busy} onPress={() => run(() => acct.act('card_rename', { card: c.id, nickname: nick, colour }))} />
        {note}
      </Sheet>
      <Sheet open={sheet === 'lost'} onClose={() => setSheet(null)} title="Lost it?">
        <Hint>Freeze first: one tap, no PIN. Then either unfreeze when you find it, or end it for good and get a new virtual card at once.</Hint>
        {c.status === 'active' ? <Button title="Freeze now" busy={busy} onPress={() => run(() => acct.act('lost_freeze', { card: c.id, why: 'lost' }))} /> : null}
        <Choice value={why} options={[['lost', 'I lost it'], ['stolen', 'It was stolen'], ['damaged', 'It is damaged']]} onChange={setWhy} />
        <Button title={d.restricted ? 'End this card' : 'End it and give me a new card'} kind="quiet" busy={busy} confirm={{ title: 'End this card for good?', body: d.restricted ? 'It can never be used again.' : 'It can never be used again. You get a new virtual card at once.', yes: 'End it' }} onPress={() => run(() => acct.act('lost_gone', { card: c.id, reason: why }))} />
        <Hint>{`After this, check your recent payments and dispute any you do not know. A physical replacement costs ${usd(d.physical_usd * 100)}.`}</Hint>
        <Button title="Order a physical card" kind="quiet" onPress={() => { setSheet(null); nav.push('AccountCardsPhysical'); }} />
        {note}
      </Sheet>
      <Sheet open={sheet === 'end'} onClose={() => setSheet(null)} title="End this card">
        <Note kind="warn">This ends the card for good.</Note>
        <Field label="Type terminate to confirm" value={confirm} onChangeText={setConfirm} autoCapitalize="none" autoCorrect={false} />
        <Button title="End this card for good" busy={busy} disabled={confirm.trim() !== 'terminate'} onPress={() => run(() => acct.act('card_delete', { card: c.id, confirm: confirm.trim() }))} />
        {note}
      </Sheet>
    </Card>
  );
}
