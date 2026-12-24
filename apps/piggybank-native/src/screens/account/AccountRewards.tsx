import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, Empty, Field, H2, Note, P, Row } from '../../ui/ui';
import { space, type, useTheme } from '../../ui/theme';
import { acct } from '../../account-api';
import { at, future, label, left, perDollar, pts, usd, type Rewards } from '../../account';
import { Bar, Hint, Kv, Page, PinField, Safety, Section, useNow, useRun } from './parts';

// Rewards: points ready to use, redeem to card balance (undo for 10 minutes), ask for merch, and what you earned.
export function AccountRewards() {
  return <Page title="Rewards" load={() => acct.rewards()}>{(r, reload) => <Body r={r} reload={reload} />}</Page>;
}
function Body({ r, reload }: { r: Rewards; reload: () => Promise<void> }) {
  const { c } = useTheme();
  const now = useNow();
  const [points, setPoints] = useState(String(r.available));
  const [pin, setPin] = useState('');
  const [item, setItem] = useState('');
  const [mpts, setMpts] = useState(String(r.min));
  const { busy, run, note } = useRun(async () => { setPin(''); setItem(''); await reload(); });
  const unlocked = r.available >= r.min && !r.hold;
  const per = (x: number) => usd(Math.floor(r.min * r.point_cents * x));
  return (
    <>
      <Card>
        <Text style={{ color: c.text2, fontSize: type.small }}>Ready to use</Text>
        <Text style={{ color: c.text, fontSize: type.display, fontWeight: '700' }}>{pts(r.available)} pts</Text>
        <Hint>{`Worth ${usd(r.value_cents)} as card balance · ${pts(r.pending)} pending`}</Hint>
        <Hint>{`One point is worth ${r.point_cents} cents. You earn ${perDollar(r.rate)} of settled spend; points unlock ${r.unlock_days} days after a purchase settles. Points are never paid out as crypto or cash.`}</Hint>
      </Card>
      {r.hold ? <Note kind="warn">{`Your points are on review: ${r.hold} They are safe; a person will tell you the outcome.`}</Note> : null}
      {!unlocked && !r.hold ? <Bar value={r.available} max={r.min} text={`Points unlock at ${pts(r.min)} (${per(1)}). ${pts(Math.max(r.min - r.available, 0))} to go.`} /> : null}
      {unlocked ? (
        <Section title="Use your points">
          <Kv rows={[['Card balance', `${per(1)} for ${pts(r.min)} pts`], ['Concierge', `${per(r.concierge_x)} for ${pts(r.min)} pts (${r.concierge_x}x)`], ['Merch', `${per(r.merch_x)} for ${pts(r.min)} pts`]]} />
          <Card>
            <Field label="Points" value={points} onChangeText={setPoints} keyboardType="number-pad" />
            <PinField value={pin} onChange={setPin} label="PIN (only above $500)" />
            <Hint>You can undo it for 10 minutes while the credit is unspent.</Hint>
            <Button title="Add to my card balance" busy={busy} onPress={() => run(() => acct.act('redeem', { points: Number(points), ...(pin ? { pin } : {}) }).finally(() => setPin('')))} />
          </Card>
          <Card>
            <H2>Merch</H2>
            <Hint>Concierge: choose points when you pay a concierge quote.</Hint>
            <Field label="Item" value={item} onChangeText={setItem} placeholder="Pig plush" maxLength={120} />
            <Field label="Points" value={mpts} onChangeText={setMpts} keyboardType="number-pad" />
            <Button title="Ask for merch" kind="quiet" busy={busy} onPress={() => run(() => acct.act('redeem_merch', { item, points: Number(mpts) }))} />
          </Card>
          {note}
        </Section>
      ) : null}
      <Section title="Redeemed">
        {r.redemptions.length ? r.redemptions.map((x) => (
          <View key={x.id} style={{ gap: space.xs }}>
            <Row title={`${pts(x.points)} pts, ${usd(x.value_cents)} ${label(x.kind)}${x.item ? ` (${x.item})` : ''}`} detail={`${at(x.at)} · ${label(x.status)}`} />
            {x.status === 'done' && future(x.undo_until, now) ? (
              <Card><P>Redeemed {usd(x.value_cents)}. Undo in {left(x.undo_until ?? '', now) ?? ''}</P><Button title="Undo" kind="quiet" busy={busy} onPress={() => run(() => acct.act('redeem_undo', { id: x.id }))} /></Card>
            ) : null}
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
