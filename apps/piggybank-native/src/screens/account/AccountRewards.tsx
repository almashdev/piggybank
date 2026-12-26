import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, Empty, Field, H2, Note, P, Row } from '../../ui/ui';
import { space, type, useTheme } from '../../ui/theme';
import { Slider } from '../../ui/Slider';
import { useNav } from '../../nav';
import { acct } from '../../account-api';
import { at, day, future, label, left, needsPin, pinOk, pointsValue, pts, usd, type Rewards } from '../../account';
import { Bar, Hint, Kv, Page, PinField, Safety, Section, useNow, useRun } from './parts';
import { Acts } from '../../ui/readonly';

// Points: points ready to use, redeem to card balance (undo for 10 minutes), ask for merch, and what you earned.
export function AccountRewards() {
  return <Page title="Points" load={() => acct.rewards()}>{(r, reload) => <Body r={r} reload={reload} />}</Page>;
}
const KIND: Record<string, string> = { statement_credit: 'to your card', concierge: 'on a concierge order', merch: 'for merch' };
function Body({ r, reload }: { r: Rewards; reload: () => Promise<void> }) {
  const { c } = useTheme();
  const nav = useNav();
  const now = useNow();
  const [item, setItem] = useState('');
  const [mpts, setMpts] = useState(String(r.min));
  const { busy, run, note } = useRun(async () => { setItem(''); await reload(); });
  const unlocked = r.available >= r.min && !r.hold;
  const per = (x: number) => usd(pointsValue(r.min, r.point_cents * x));
  const next = r.lots.filter((l) => l.state === 'confirmed' && future(l.available_at, now)).sort((a, b) => a.available_at!.localeCompare(b.available_at!))[0];
  const undo = r.redemptions.filter((x) => x.status === 'done' && x.kind !== 'concierge' && future(x.undo_until, now));
  return (
    <>
      <Card>
        <Text style={{ color: c.text2, fontSize: type.small }}>Ready to use</Text>
        <Text style={{ color: c.text, fontSize: type.display, fontWeight: '700' }}>{pts(r.available)} points</Text>
        <Hint>{`Worth ${usd(r.value_cents)} on your card`}</Hint>
        {r.pending > 0 ? <Hint>{`${pts(r.pending)} more on the way${next ? `. The next ${pts(next.pts)} are ready on ${day(next.available_at)}` : ''}.`}</Hint> : null}
      </Card>
      {undo.map((x) => <Card key={x.id}><P>{`${usd(x.value_cents)} ${x.kind === 'merch' ? 'of merch is asked for' : 'is on your card'}. You can undo it for ${left(x.undo_until ?? '', now) ?? 'a moment'}.`}</P><Button title="Undo" kind="quiet" busy={busy} onPress={() => run(() => acct.act('redeem_undo', { id: x.id }))} /></Card>)}
      {r.hold ? <Note kind="warn">{`Your points are on review: ${r.hold} They are safe; a person will tell you the outcome.`}</Note> : null}
      {!unlocked && !r.hold ? <Bar value={r.available} max={r.min} text={`${pts(Math.max(r.min - r.available, 0))} points to go. You use ${pts(r.min)} or more at a time, worth ${per(1)}.`} /> : null}
      {unlocked ? (
        <Section title="Use your points">
          <Acts><Use r={r} reload={reload} /></Acts>
          <Card><H2>Worth more on concierge orders</H2><P>{`${pts(r.min)} points are ${per(r.concierge_x)} there, in place of ${per(1)}.`}</P><Button title="See the offers" kind="quiet" onPress={() => nav.push('AccountConcierge')} /></Card>
          <Acts><Card>
            <H2>Swap points for merch</H2>
            <Field label="Item" value={item} onChangeText={setItem} placeholder="Pig plush" maxLength={120} />
            <Field label="Points" value={mpts} onChangeText={setMpts} keyboardType="number-pad" />
            <Hint>{`${pts(r.min)} points are worth ${per(r.merch_x)} of merch.`}</Hint>
            <Button title="Ask for it" kind="quiet" busy={busy} onPress={() => run(() => acct.act('redeem_merch', { item, points: Number(mpts) }))} />
          </Card></Acts>
          {note}
        </Section>
      ) : null}
      <Section title="How points work">
        <Card><Kv rows={[['You earn', `${r.rate} ${r.rate === 1 ? 'point' : 'points'} for each dollar you spend`], ['They unlock', `${r.unlock_days} days after a payment settles`], ['They are worth', `${r.point_cents} cents each on your card`], ['They expire', 'only after 12 months with no card spend, and we remind you before']]} /></Card>
        <Hint>Points are never paid out as crypto or cash. Earn more per dollar with a higher tier.</Hint>
        <Button title="See the tiers" kind="quiet" onPress={() => nav.push('AccountTier')} />
      </Section>
      <Section title="Earned">
        {r.lots.length ? r.lots.map((l) => <Row key={l.id} title={l.merchant ?? label(l.source)} detail={at(l.at)} trailing={`+${pts(l.pts)}`} state={l.state === 'confirmed' && l.available_at ? (future(l.available_at, now) ? `Ready ${at(l.available_at).split(',')[0]}` : 'Ready') : l.state === 'pending' ? 'When it settles' : label(l.state)} />)
          : <Empty title="No points yet" body="Every dollar you spend earns points." />}
      </Section>
      {r.redemptions.length ? <Section title="Used">{r.redemptions.map((x) => <Row key={x.id} title={`${usd(x.value_cents)} ${KIND[x.kind] ?? label(x.kind)}${x.item ? `: ${x.item}` : ''}`} detail={at(x.at)} trailing={`-${pts(x.points)}`} state={label(x.status)} />)}</Section> : null}
      <Safety />
    </>
  );
}
/** Points into card balance: slide to how many, see the dollars, then confirm. */
function Use({ r, reload }: { r: Rewards; reload: () => Promise<void> }) {
  const { c } = useTheme();
  const [all, setWant] = useState(r.available), want = Math.min(all, r.available);
  const [pin, setPin] = useState('');
  const { busy, run, note } = useRun(reload);
  // below the least it can be only while a number is being typed
  const n = want, cents = pointsValue(n, r.point_cents), ask = needsPin(cents);
  return (
    <Card>
      <H2>Add to my card balance</H2>
      <Text accessibilityLiveRegion="polite" style={{ color: c.text, fontSize: type.display, fontWeight: '800' }}>{usd(cents)}</Text>
      <Hint>{`for ${pts(n)} points. You keep ${pts(r.available - n)}.`}</Hint>
      <Slider label="How many points" text={`${pts(n)} points, ${usd(cents)}`} min={r.min} max={r.available} value={Math.max(r.min, n)} onChange={setWant} />
      <Field label={`Points, ${pts(r.min)} or more`} value={String(n)} onChangeText={(t) => setWant(Math.min(r.available, Number(t.replace(/\D/g, '').slice(0, 9))))} onBlur={() => setWant((v) => Math.max(r.min, v))} keyboardType="number-pad" returnKeyType="done" />
      {ask ? <PinField value={pin} onChange={setPin} /> : null}
      <Button title={`Use ${pts(n)} points`} busy={busy} disabled={n < r.min || (ask && !pinOk(pin))} confirm={{ title: `${pts(n)} points become ${usd(cents)} on your card`, body: 'You can undo it for 10 minutes while the money is unspent.', yes: `Add ${usd(cents)}` }} onPress={() => run(() => acct.act('redeem', { points: n, ...(ask ? { pin } : {}) }).finally(() => setPin('')))} />
      {note}
    </Card>
  );
}
