import { useState } from 'react';
import { Share, View } from 'react-native';
import { Button, Card, Empty, Field, P, Row } from '@almash/kit/native-app/ui';
import { acct } from '../../account-api';
import { day, label, pct, usd, type Board, type Refer } from '../../account';
import { Choice, CopyButton, Hint, Kv, Page, Section, useRun } from './parts';

// Refer a friend: your link, what you earned, your friends (aliases only), the monthly leaderboard and payouts.
const PIGS = ['🐷', '🐽', '🐖', '🐗', '🌸', '⭐', '💎', '🍀'];
export function AccountReferral() {
  return <Page title="Refer a friend" load={() => acct.referral()}>{({ d, b, link }, reload) => <Body d={d} b={b} link={link} reload={reload} />}</Page>;
}
function Body({ d, b, link, reload }: { d: Refer; b: Board; link: string; reload: () => Promise<void> }) {
  const [name, setName] = useState(b.name ?? '');
  const [on, setOn] = useState(b.on || !b.name);
  const { busy, run, note } = useRun(reload);
  return (
    <>
      <Card>
        <P>{`Earn ${pct(d.bps)} of everything your friends spend with their card, for life, paid into your card balance within 2 weeks of each purchase.`}</P>
        {link ? <Hint>{link}</Hint> : <Hint>Your code: {d.code}</Hint>}
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}><CopyButton text={link || d.code} title={link ? 'Copy my link' : 'Copy my code'} />{link ? <Button title="Share my link" kind="quiet" onPress={() => Share.share({ message: link })} /> : null}</View>
        <Hint>{`A friend counts once they spend ${usd(d.active_usd * 100)}. Your own accounts do not count. We never show who your friends are: only an alias.`}</Hint>
      </Card>
      <Kv rows={[['Invited', String(d.invited)], ['Active', String(d.active)], ['This month', usd(d.month_cents)], ['Paid so far', usd(d.lifetime_cents)], ['On its way', usd(d.pending_cents)]]} />
      <Section title="Your friends">{d.people.length ? d.people.map((p) => <Row key={p.alias} title={p.alias} detail={p.active ? 'active' : 'not active yet'} trailing={usd(p.earned_cents)} />) : <Empty title="Nobody yet" body="Share your link: you earn on every purchase they make." />}</Section>
      <Section title={`Leaderboard, ${b.month}`}>
        <Hint>{`The top referrers this month by friends who became active. Only people who opted in, under a name they chose; earnings shown as a range. ${b.prizes}`}</Hint>
        {b.rows.length ? b.rows.map((r) => <Row key={r.rank + r.name} title={`${PIGS[r.avatar % PIGS.length]} ${r.rank}. ${r.name}${r.me ? ' (you)' : ''}`} detail={`${r.active} active · ${r.earned}`} />) : <Empty title="Nobody is on the board yet this month" body="Opt in below and invite a friend." />}
        <Field label="Display name (3 to 20 letters or numbers)" value={name} onChangeText={setName} maxLength={20} autoComplete="nickname" />
        <Choice value={on ? 'on' : 'off'} options={[['on', 'Show me on the leaderboard'], ['off', 'Hide me']]} onChange={(v) => setOn(v === 'on')} />
        <Hint>Hide yourself at any time. Never your Telegram name or email.</Hint>
        <Button title={b.on ? 'Save' : 'Show me on the leaderboard'} busy={busy} onPress={() => run(() => acct.act('leaderboard_set', { name, on }))} />
        {note}
      </Section>
      <Section title="Payouts">{d.payouts.length ? d.payouts.map((p, i) => <Row key={i} title={usd(p.cents)} detail={p.status === 'paid' ? `paid ${day(p.paid_at)}` : `${label(p.status)}, due by ${day(p.due_at)}`} />) : <Hint>No payouts yet.</Hint>}</Section>
    </>
  );
}
