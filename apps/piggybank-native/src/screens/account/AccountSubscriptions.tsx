import { Text, View } from 'react-native';
import { Button, Card, Empty, H2, Note } from '../../ui/ui';
import { space, type, useTheme } from '../../ui/theme';
import { acct } from '../../account-api';
import { useNav } from '../../nav';
import { day, usd, type Sub, type Subs } from '../../account';
import { Hint, Page, Section, useRun } from './parts';

// Subscriptions: what repeats, what it costs a month, what is due next. Block one, or let it go on while the cards are paused.
export function AccountSubscriptions() {
  return <Page title="Subscriptions" load={() => acct.subscriptions()}>{(d, reload) => <Body d={d} reload={reload} />}</Page>;
}
function Body({ d, reload }: { d: Subs; reload: () => Promise<void> }) {
  const { c } = useTheme();
  const nav = useNav();
  const on = d.rows.filter((r) => !r.blocked), off = d.rows.filter((r) => r.blocked), short = d.next_7d_cents > d.balance_cents;
  if (!d.rows.length) return <>
    <Empty title="No subscriptions found yet" body="When the same shop charges you every month or every year, it shows up here after the second payment." />
    <Hint>Starting one? Make a card locked to one shop, with a monthly limit.</Hint>
    <Button title="Open cards" kind="quiet" onPress={() => nav.push('AccountCards')} /></>;
  return (
    <>
      <Card>
        <Text style={{ color: c.text2, fontSize: type.small }}>Every month</Text>
        <Text adjustsFontSizeToFit numberOfLines={1} style={{ color: c.text, fontSize: type.display, fontWeight: '800' }}>{usd(d.month_cents)}</Text>
        <Hint>{`That is ${usd(d.year_cents)} a year.`}</Hint>
        {short ? <><Note kind="warn">{`${usd(d.next_7d_cents)} is due in the next 7 days and your balance is ${usd(d.balance_cents)}.`}</Note><Button title="Top up" onPress={() => nav.push('AccountTopup')} /></>
          : d.next_7d_cents > 0 ? <Hint>{`${usd(d.next_7d_cents)} is due in the next 7 days. Your balance covers it.`}</Hint> : null}
      </Card>
      <Section title="Active">{on.length ? on.map((s) => <One key={s.merchant_id} s={s} reload={reload} />) : <Hint>None right now.</Hint>}</Section>
      {off.length ? <Section title="Blocked">{off.map((s) => <Blocked key={s.merchant_id} s={s} reload={reload} />)}</Section> : null}
      <Hint>Blocking stops the next payment. It does not cancel the contract: cancel with the shop too.</Hint>
    </>
  );
}
function One({ s, reload }: { s: Sub; reload: () => Promise<void> }) {
  const { busy, run, note } = useRun(reload);
  return (
    <Card>
      <H2>{s.merchant}</H2>
      <Hint>{`${usd(s.last_cents)} ${s.yearly ? 'a year' : 'a month'}. Next around ${day(s.next_at)}${s.card ? `, from ${s.card}` : ''}`}</Hint>
      {s.before_cents !== null && s.last_cents > s.before_cents ? <Note kind="warn">{`Went up from ${usd(s.before_cents)} to ${usd(s.last_cents)}.`}</Note> : null}
      {s.in_pause ? <Hint>Paid also while your cards are paused.</Hint> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
        <Button title="Block it" kind="quiet" busy={busy} confirm={{ title: `Block ${s.merchant}?`, body: 'Its next payment is declined. You can allow it again here.', yes: 'Block' }} onPress={() => run(() => acct.act('merchant_block', { merchant_id: s.merchant_id, on: true }))} />
        <Button title={s.in_pause ? 'Stop it in a pause' : 'Allow it in a pause'} kind="quiet" busy={busy} onPress={() => run(() => acct.act('sub_allow', { merchant_id: s.merchant_id, on: !s.in_pause }))} />
      </View>
      {note}
    </Card>
  );
}
function Blocked({ s, reload }: { s: Sub; reload: () => Promise<void> }) {
  const { busy, run, note } = useRun(reload);
  return <Card><H2>{s.merchant}</H2><Button title={`Allow ${s.merchant}`} kind="quiet" busy={busy} onPress={() => run(() => acct.act('merchant_block', { merchant_id: s.merchant_id, on: false }))} />{note}</Card>;
}
