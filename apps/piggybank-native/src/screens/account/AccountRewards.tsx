import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, Empty, Field, H2, Note, P, Row } from '../../ui/ui';
import { space, type, useTheme } from '../../ui/theme';
import { Slider } from '../../ui/Slider';
import { useNav } from '../../nav';
import { acct } from '../../account-api';
import { at, future, label, left, needsPin, perDollar, pinOk, pointsValue, pts, usd, type Rewards } from '../../account';
import { Bar, Hint, Kv, Page, PinField, Safety, Section, useNow, useRun } from './parts';

// Rewards: points ready to use, redeem to card balance (undo for 10 minutes), ask for merch, and what you earned.
export function AccountRewards() {
  return <Page title="Rewards" load={() => acct.rewards()}>{(r, reload) => <Body r={r} reload={reload} />}</Page>;
}
function Body({ r, reload }: { r: Rewards; reload: () => Promise<void> }) {
  const { c } = useTheme();
  const now = useNow();
  const [item, setItem] = useState('');
  const [mpts, setMpts] = useState(String(r.min));
  const { busy, run, note } = useRun(async () => { setItem(''); await reload(); });
  const unlocked = r.available >= r.min && !r.hold;
  const per = (x: number) => usd(pointsValue(r.min, r.point_cents * x));
  const undo = r.redemptions.filter((x) => x.status === 'done' && x.kind !== 'concierge' && future(x.undo_until, now));
  return (
    <>
      <Card>
        <Text style={{ color: c.text2, fontSize: type.small }}>Ready to use</Text>
        <Text style={{ color: c.text, fontSize: type.display, fontWeight: '700' }}>{pts(r.available)} pts</Text>
        <Hint>{`Worth ${usd(r.value_cents)} as card balance · ${pts(r.pending)} pending`}</Hint>
        <Hint>{`One point is worth ${r.point_cents} cents. You earn ${perDollar(r.rate)} of settled spend; points unlock ${r.unlock_days} days after a purchase settles. Points are never paid out as crypto or cash.`}</Hint>
      </Card>
      {undo.map((x) => <Card key={x.id}><P>{`${usd(x.value_cents)} ${x.kind === 'merch' ? 'of merch is asked for' : 'is on your card'}. You can undo it for ${left(x.undo_until ?? '', now) ?? 'a moment'}.`}</P><Button title="Undo" kind="quiet" busy={busy} onPress={() => run(() => acct.act('redeem_undo', { id: x.id }))} /></Card>)}
      {r.hold ? <Note kind="warn">{`Your points are on review: ${r.hold} They are safe; a person will tell you the outcome.`}</Note> : null}
      {!unlocked && !r.hold ? <Bar value={r.available} max={r.min} text={`Points unlock at ${pts(r.min)} (${per(1)}). ${pts(Math.max(r.min - r.available, 0))} to go.`} /> : null}
      {unlocked ? (
        <Section title="Use your points">
          <Kv rows={[['Card balance', `${per(1)} for ${pts(r.min)} pts`], ['Concierge orders', `${per(r.concierge_x)} for ${pts(r.min)} pts (${r.concierge_x}x)`], ['Merch', `${per(r.merch_x)} for ${pts(r.min)} pts`]]} />
          <Use r={r} reload={reload} />
          <Card>
            <H2>Merch</H2>
            <Field label="Item" value={item} onChangeText={setItem} placeholder="Pig plush" maxLength={120} />
            <Field label="Points" value={mpts} onChangeText={setMpts} keyboardType="number-pad" />
            <Button title="Ask for merch" kind="quiet" busy={busy} onPress={() => run(() => acct.act('redeem_merch', { item, points: Number(mpts) }))} />
          </Card>
          {note}
        </Section>
      ) : null}
      <Section title="Redeemed">
        {r.redemptions.length ? r.redemptions.map((x) => (
          <View key={x.id}>
            <Row title={`${pts(x.points)} pts, ${usd(x.value_cents)} ${label(x.kind)}${x.item ? ` (${x.item})` : ''}`} detail={`${at(x.at)} · ${label(x.status)}`} />
          </View>)) : <Hint>Nothing redeemed yet.</Hint>}
      </Section>
      <Section title="Earned">
        {r.lots.length ? r.lots.map((l) => <Row key={l.id} title={`${l.merchant ?? label(l.source)} · ${pts(l.pts)} pts`} detail={`${at(l.at)} · ${l.state === 'confirmed' && l.available_at ? `Usable from ${at(l.available_at)}` : label(l.state)}`} />)
          : <Empty title="No points yet" body="Every dollar you spend earns points." />}
      </Section>
      <Safety />
    </>
  );
}
/** Points into card balance: slide to how many, see the dollars, then confirm. */
function Use({ r, reload }: { r: Rewards; reload: () => Promise<void> }) {
  const { c } = useTheme();
  const nav = useNav();
  const [want, setWant] = useState(r.available);
  const [pin, setPin] = useState('');
  const { busy, run, note } = useRun(reload);
  const n = Math.max(r.min, Math.min(r.available, want)), cents = pointsValue(n, r.point_cents), ask = needsPin(cents);
  return (
    <Card>
      <H2>Add to my card balance</H2>
      <Text accessibilityLiveRegion="polite" style={{ color: c.text, fontSize: type.display, fontWeight: '800' }}>{usd(cents)}</Text>
      <Hint>{`for ${pts(n)} points. You keep ${pts(r.available - n)}.`}</Hint>
      <Slider label="How many points" text={`${pts(n)} points, ${usd(cents)}`} min={r.min} max={r.available} value={n} onChange={setWant} />
      {ask ? <PinField value={pin} onChange={setPin} /> : null}
      <Button title={`Use ${pts(n)} points`} busy={busy} disabled={ask && !pinOk(pin)} confirm={{ title: `${pts(n)} points become ${usd(cents)} on your card`, body: 'You can undo it for 10 minutes while the money is unspent.', yes: `Add ${usd(cents)}` }} onPress={() => run(() => acct.act('redeem', { points: n, ...(ask ? { pin } : {}) }).finally(() => setPin('')))} />
      {note}
      <Button title="Points are worth more on concierge orders" kind="quiet" onPress={() => nav.push('AccountConcierge')} />
    </Card>
  );
}
