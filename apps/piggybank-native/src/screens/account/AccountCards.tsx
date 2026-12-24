import { useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Field, H2, Note, P, Sheet } from '../../ui/ui';
import { space } from '../../ui/theme';
import { acct } from '../../account-api';
import { useNav } from '../../nav';
import type { Answer } from '@almash/kit/native-app/api-core';
import { PRESETS, day, label, made, pinOk, usd, type CardJson, type Cards } from '../../account';
import { CardFace, Choice, Hint, Page, PinField, Safety, Section, useRun } from './parts';

// Cards: freeze and unfreeze, limits, where the card works, blocked shops, name and colour, lost card, end a card, a new
// card, the holiday pause. The PIN goes only to the server, which asks the database to check it.
export function AccountCards({ focus, open }: { focus?: string; open?: 'limits' }) {
  return <Page title="Cards" keep="cards" load={() => acct.cards()}>{(d, reload) => <Body d={d} reload={reload} focus={focus} open={open} />}</Page>;
}
function Body({ d, reload, focus, open }: { d: Cards; reload: () => Promise<void>; focus?: string; open?: 'limits' }) {
  const nav = useNav();
  const live = d.cards.filter((c) => c.status !== 'terminated');
  const virtuals = live.filter((c) => c.kind !== 'physical').length;
  const [kind, setKind] = useState('virtual');
  const [nick, setNick] = useState('');
  const [days, setDays] = useState('');
  const [pin, setPin] = useState('');
  const { busy, run, note } = useRun(async () => { setPin(''); setNick(''); setDays(''); await reload(); });
  return (
    <>
      {d.pause_until ? <Card><P>Your cards are paused until {day(d.pause_until)}. They wake up on their own then.</P><PinField value={pin} onChange={setPin} label="PIN (needed to unfreeze or raise a limit)" /><Button title="End the pause now" busy={busy} onPress={() => run(() => acct.act('pause_end', { pin }))} /></Card> : null}
      {!live.length ? <Hint>No cards yet. Your first virtual card is made as soon as you accept the terms.</Hint> : null}
      {[...live].sort((a, b) => (a.id === focus ? -1 : b.id === focus ? 1 : 0)).map((c) => <One key={c.id} c={c} d={d} reload={reload} first={c.id === focus ? open : undefined} />)}
      <Section title="Physical card">
        <Hint>Your tier's numberless card, sent to you.</Hint>
        <Button title="Order a physical card" kind="quiet" onPress={() => nav.push('AccountCardsPhysical')} />
      </Section>
      <Section title="New card">
        <Hint>{`${d.tier.name} includes ${d.tier.virtual_max} virtual cards. You have ${virtuals}.${d.tier.disposable ? ' Single-use cards end on their own after their first payment.' : ' Single-use cards come with Truffle and Vault.'}`}</Hint>
        <Choice value={kind} options={[['virtual', 'Virtual'], ...(d.tier.disposable ? [['disposable', 'Single-use'] as [string, string]] : [])]} onChange={setKind} />
        <Field label="Name" value={nick} onChangeText={setNick} maxLength={30} placeholder="Online shopping" />
        <Button title="Make the card" busy={busy} onPress={() => run(() => acct.act('card_new', { kind, nickname: nick }))} />
      </Section>
      {!d.pause_until ? (
        <Section title="Holiday pause">
          <Hint>Pause every card for 1 to 90 days. They wake up on their own.</Hint>
          <Field label="Days" value={days} onChangeText={setDays} keyboardType="number-pad" maxLength={2} />
          <Button title="Pause my cards" busy={busy} onPress={() => run(() => acct.act('pause_set', { days: Number(days) }))} />
        </Section>
      ) : null}
      {note}
      <Safety />
    </>
  );
}
function One({ c, d, reload, first }: { c: CardJson; d: Cards; reload: () => Promise<void>; first?: 'limits' }) {
  const nav = useNav();
  const [pin, setPin] = useState('');
  const [limits, setLimits] = useState({ per_tx_usd: String(c.per_tx_usd ?? ''), daily_usd: String(c.daily_usd ?? ''), monthly_usd: String(c.monthly_usd ?? '') });
  const [ctl, setCtl] = useState({ online: c.online, in_store: c.in_store, contactless: c.contactless, atm: c.atm, foreign: c.foreign });
  const [nick, setNick] = useState(c.nickname);
  const [colour, setColour] = useState(c.colour);
  const [sheet, setSheet] = useState<null | 'limits' | 'where' | 'name' | 'lost' | 'end'>(first ?? null);
  const [confirm, setConfirm] = useState('');
  const { busy, run, note, setMsg } = useRun(async () => { setSheet(null); setPin(''); setConfirm(''); await reload(); });
  const wait = !made(c.status);
  const pinRun = (fn: () => Promise<Answer<{ say?: string }>>) => run(async () => { const r = await fn(); if (!r.ok) setPin(''); return r; });
  const show = (s: 'limits' | 'where' | 'name' | 'lost' | 'end') => { setPin(''); setMsg(null); setSheet(s); };
  const by = c.frozen_by ? ` (by ${c.frozen_by === 'user' ? 'you' : c.frozen_by === 'pause' ? 'your pause' : c.frozen_by === 'lost' ? 'the lost card steps' : 'PiggyBank'})` : '';
  const WHERE: Array<[keyof typeof ctl, string]> = [['online', 'Online'], ['in_store', 'In store'], ['contactless', 'Contactless'], ['atm', 'ATM'], ['foreign', 'Shops outside the US']];
  return (
    <Card>
      <CardFace c={c} />
      <H2>{c.label}</H2>
      <Hint>{`${label(c.kind)} card · ${c.status === 'pending_ship' ? 'Being made and sent' : label(c.status)}${by}`}</Hint>
      <Hint>Spent today {usd(c.spent_today)} · this month {usd(c.spent_month)}</Hint>
      {c.status === 'active' ? <Button title="Freeze" kind="quiet" busy={busy} onPress={() => run(() => acct.act('card_freeze', { card: c.id }))} /> : null}
      {c.status === 'frozen' && ['user', 'lost'].includes(c.frozen_by ?? '') ? <><PinField value={pin} onChange={setPin} label="PIN (needed to unfreeze)" /><Button title="Unfreeze" busy={busy} disabled={!pinOk(pin)} onPress={() => pinRun(() => acct.act('card_unfreeze', { card: c.id, pin }))} /></> : null}
      {!wait ? <Button title="Show card details" onPress={() => nav.push('AccountCardsItemReveal', { id: c.id })} /> : null}
      {wait ? <Hint>{c.kind === 'physical' ? 'Your card is on its way. You can use it once it arrives and you activate it.' : 'Your card is being made. This takes a few seconds.'}</Hint> : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
        <Button title="Limits" kind="quiet" onPress={() => show('limits')} />
        <Button title="Where it works" kind="quiet" onPress={() => show('where')} />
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
        {WHERE.map(([k, l]) => <View key={k} style={{ gap: space.xs }}><P>{l}</P><Choice value={ctl[k] ? 'on' : 'off'} options={[['on', 'On'], ['off', 'Off']]} onChange={(v) => setCtl({ ...ctl, [k]: v === 'on' })} /></View>)}
        <Button title="Save" busy={busy} onPress={() => run(() => acct.act('card_controls', { card: c.id, ...ctl }))} />
        <H2>Blocked kinds of shop</H2>
        {PRESETS.map(([k, l, mccs]) => { const on = mccs.every((m) => c.blocked_mccs.includes(m)); return <Button key={k} kind="quiet" title={on ? `Allow ${l.toLowerCase()}` : `Block ${l.toLowerCase()}`} busy={busy} onPress={() => run(() => acct.act('card_controls', { card: c.id, preset: k, on: !on }))} />; })}
        {c.blocked_merchants.length ? <><H2>Blocked merchants</H2>{c.blocked_merchants.map((m) => <Button key={m} kind="quiet" title={`Unblock ${m}`} busy={busy} onPress={() => run(() => acct.act('merchant_block', { merchant_id: m, on: false }))} />)}</> : null}
        {note}
      </Sheet>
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
        <Button title="It is gone: end it and give me a new card" kind="quiet" busy={busy} confirm={{ title: 'End this card for good?', body: 'It can never be used again. You get a new virtual card at once.', yes: 'End it' }} onPress={() => run(() => acct.act('lost_gone', { card: c.id }))} />
        <Hint>{`After this, check your recent payments and dispute any you do not know. A physical replacement costs ${usd(d.physical_usd * 100)}.`}</Hint>
        <Button title="Order a physical card" kind="quiet" onPress={() => { setSheet(null); nav.push('AccountCardsPhysical'); }} />
        {note}
      </Sheet>
      <Sheet open={sheet === 'end'} onClose={() => setSheet(null)} title="End this card">
        <Note kind="warn">This ends the card for good.</Note>
        <Field label="Type terminate to confirm" value={confirm} onChangeText={setConfirm} autoCapitalize="none" autoCorrect={false} />
        <Button title="End this card for good" busy={busy} disabled={confirm !== 'terminate'} onPress={() => run(() => acct.act('card_delete', { card: c.id, confirm }))} />
        {note}
      </Sheet>
    </Card>
  );
}
