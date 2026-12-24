import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { Button, Card as Box, Empty, H2, Note, P, Reveal, Row, Screen } from '@almash/kit/native-app/ui';
import { useTheme, space, type } from '@almash/kit/native-app/theme';
import { api } from '../../session';
import { acct } from '../../account-api';
import { useNav } from '../../nav';
import { at, checkLines, future, day, label, pts, usd, type DataChecks, type Home } from '../../account';
import { Bar, CardFace, DataBox, Hint, Page, Safety, Section, useRun } from './parts';
import type { Me } from '../../api';

// The account home, as the site's /account: your money, your cards, recent payments, open cases and your data. Card numbers,
// CVV and PINs never reach the app: the site only returns what the issuer shows, masked.
export function CardScreen() {
  const [me, setMe] = useState<Me | null>(null);
  const [tick, setTick] = useState(0);
  const loadMe = useCallback(async () => { const m = await api.me(); if (m.ok) setMe(m.data); }, []);
  useEffect(() => { Promise.resolve().then(loadMe); }, [loadMe, tick]);
  if (me && !me.terms_ok) return <Terms onDone={() => setTick((t) => t + 1)} />;
  return (
    <Page title="Your money" load={() => acct.home()} deps={[tick]}>
      {(d, reload) => <Body d={d} reload={reload} email={me?.email ?? null} deletion={me?.deletion_requested ?? false} />}
    </Page>
  );
}
export { CardScreen as Card };

function Terms({ onDone }: { onDone: () => void }) {
  const { busy, run, note } = useRun(async () => onDone());
  return (
    <Screen>
      <H2>Cardholder terms</H2>
      <P>Read the cardholder terms, then accept them to open your account. Your first virtual card is made right after.</P>
      <Button title="Read the cardholder terms" kind="quiet" onPress={() => Linking.openURL('https://piggybank.cards/cardholder-terms')} />
      <Button title="I accept the terms" busy={busy} onPress={() => run(() => api.termsAck().then((r) => (r.ok ? { ok: true as const, data: { say: 'Accepted.' } } : r)))} />
      {note}
    </Screen>
  );
}

function Body({ d, reload, email, deletion }: { d: Home; reload: () => Promise<void>; email: string | null; deletion: boolean }) {
  const nav = useNav();
  const { c } = useTheme();
  const { busy, run, note } = useRun(reload);
  const toNext = d.next_tier_cents ? Math.max(d.next_tier_cents - d.spend_90d_cents, 0) : 0;
  const active = d.cards.some((x) => x.status === 'active');
  return (
    <>
      <Checks />
      {d.restricted ? <Note kind="warn">Your account has an open case and your cards are paused. Your balance is safe.</Note> : null}
      {d.restricted ? <Button title="See what happens next" kind="quiet" onPress={() => nav.push('AccountCases')} /> : null}
      {d.pause_until && !d.restricted ? <Note kind="warn">Your cards are paused until {day(d.pause_until)}.</Note> : null}
      {d.pause_until && !d.restricted ? <Button title="End the pause" kind="quiet" onPress={() => nav.push('AccountCards')} /> : null}
      {!d.pin_set ? <><Note kind="warn">Set your 6-digit spending PIN. You need it to see card details and to unfreeze a card.</Note><Button title="Set it now" kind="quiet" onPress={() => nav.push('AccountSecurity')} /></> : null}
      <Hint>{email ?? (d.telegram ? 'Your Telegram account' : '')}</Hint>
      <Reveal i={0}>
        <Box>
          <Text style={{ color: c.text2, fontSize: type.small }}>Available</Text>
          <Text accessibilityLabel={`Available ${usd(d.balance_cents)}`} style={{ color: c.text, fontSize: type.display, fontWeight: '700' }}>{usd(d.balance_cents)}</Text>
          <Hint>Pending {usd(d.pending_cents)} · Points {pts(d.points_available)} ({usd(d.points_value_cents)}) · {d.tier_name}</Hint>
          <View style={{ flexDirection: 'row', gap: space.s, flexWrap: 'wrap' }}>
            <Button title="Top up" onPress={() => nav.push('AccountTopup')} />
            <Button title="Cards" kind="quiet" onPress={() => nav.push('AccountCards')} />
            <Button title="Rewards" kind="quiet" onPress={() => nav.push('AccountRewards')} />
          </View>
          <Hint>The only fee is {d.fee_bps / 100}% on each top-up, shown before you send. No PiggyBank fees on spending.</Hint>
        </Box>
      </Reveal>
      {d.next_tier ? <Bar value={d.spend_90d_cents} max={d.next_tier_cents ?? 1} text={`${usd(d.spend_90d_cents)} spent in 90 days. ${toNext > 0 ? `${usd(toNext)} more for ${d.next_tier_name}.` : `You qualify for ${d.next_tier_name}.`}`} /> : null}
      {d.grace_until && future(d.grace_until) ? <><Note kind="warn">Your tier changes on {day(d.grace_until)} unless your 90-day spend gets back up. Your points stay yours.</Note><Button title="Details" kind="quiet" onPress={() => nav.push('AccountTier')} /></> : null}
      <Section title="Your cards">
        {d.cards.length ? d.cards.map((k, i) => <Reveal key={k.id} i={i}><Pressable accessibilityRole="button" accessibilityLabel={`Open ${k.nickname}`} onPress={() => nav.push('AccountCards', { focus: k.id })}><CardFace c={k} /></Pressable></Reveal>)
          : <Empty title="Your first card is being made" body="It shows up here in a few seconds." />}
        {active ? <Button title="Freeze all cards" kind="quiet" busy={busy} onPress={() => run(() => acct.act('card_freeze'))} /> : null}
        {note}
      </Section>
      <Section title="Recent payments">
        {d.recent.length ? <>{d.recent.map((t) => <Row key={t.id} title={t.merchant} detail={`${at(t.at)} · ${t.category}${t.decline ? ` · ${t.decline.reason}` : ''}`} trailing={`${usd(t.amount_cents)} · ${label(t.status)}`} onPress={() => nav.push('AccountTransactionsItem', { id: t.id })} />)}
          <Button title="All payments" kind="quiet" onPress={() => nav.push('AccountTransactions')} /></>
          : <><Empty title="No payments yet" body="Your first tap will show up here in seconds." /><Button title="Top up" onPress={() => nav.push('AccountTopup')} /></>}
      </Section>
      {d.open_cases > 0 ? <Button title={`${d.open_cases} open ${d.open_cases === 1 ? 'case' : 'cases'}: a person replies within the time shown`} kind="quiet" onPress={() => nav.push('AccountCases')} /> : null}
      <Button title="Message support" kind="quiet" onPress={() => nav.push('Support')} />
      <Button title="Open Telegram" kind="quiet" onPress={() => Linking.openURL('https://piggybank.cards/go/telegram')} />
      <DataBox asked={deletion} onAsked={reload} />
      <Safety />
    </>
  );
}

// Details to check or fix (REQ-029), as the site's pop-up on /account.
function Checks() {
  const [d, setD] = useState<DataChecks | null>(null);
  useEffect(() => { acct.dataChecks().then((r) => { if (r.ok) setD(r.data); }); }, []);
  return <>{checkLines(d).map((l) => <Note key={l.key} kind={l.blocking ? 'bad' : 'warn'}>{l.text}</Note>)}</>;
}
