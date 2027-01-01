import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, Text, View, type ScrollViewInstance } from 'react-native';
import { Button, Card as Box, Dot, Empty, Field, H2, Note, P, Pressy, Reveal, Row, Screen } from '../../ui/ui';
import { FIXED_TEXT, space, type, useLayout, useTheme } from '../../ui/theme';
import { Icon, type IconName } from '../../icons';
import { api } from '../../session';
import { acct } from '../../account-api';
import { useNav } from '../../nav';
import { useAuth } from '../../auth';
import { byDay, checkLines, day, future, left, made, pts, txState, usd, type CardJson, type DataChecks, type Home, type TxJson } from '../../account';
import { Bar, CardFace, Hint, Page, Safety, Section, firm, useNow, useRun } from './parts';
import type { Me } from '../../api';
import { Acts, useReadOnly } from '../../ui/readonly';

// The account home: the card first, the balance under it, four actions, then the latest payments by day. Card numbers, CVV and
// PINs never reach the app: the site only returns what the issuer shows, masked.
export function CardScreen() {
  const [me, setMe] = useState<Me | null>(null);
  const [tick, setTick] = useState(0);
  const loadMe = useCallback(async () => { const m = await api.me(); if (m.ok) setMe(m.data); }, []);
  useEffect(() => { void Promise.resolve().then(loadMe); }, [loadMe, tick]);
  if (me && !me.terms_ok) return <Terms onDone={() => setTick((t) => t + 1)} />;
  return (
    <Page title="My card" keep="home" stamp load={() => acct.home()} deps={[tick]}>
      {(d, reload) => <Body d={d} reload={reload} />}
    </Page>
  );
}
export { CardScreen as Card };

function Terms({ onDone }: { onDone: () => void }) {
  const { go } = useAuth();
  const { busy, run, note } = useRun(async () => onDone());
  if (useReadOnly()) return <Screen><P>This cardholder has not accepted the current terms yet, so their account pages are closed.</P></Screen>;
  return (
    <Screen>
      <P>Read the cardholder terms, then accept them to open your account. Your first virtual card is made right after.</P>
      <Button title="Read the cardholder terms" kind="quiet" onPress={() => go({ k: 'go', portal: 'explore', tab: 'home', name: 'SitePage', params: { path: '/cardholder-terms' } })} />
      <Button title="I accept the terms" busy={busy} onPress={() => run(() => api.termsAck().then((r) => (r.ok ? { ok: true as const, data: { say: 'Accepted.' } } : r)))} />
      {note}
    </Screen>
  );
}

function Round({ icon, label, onPress, busy, tone }: { icon: IconName; label: string; onPress: () => void; busy?: boolean; tone?: string }) {
  const { c } = useTheme();
  return (
    <Pressy label={label} disabled={busy} onPress={onPress} style={{ flex: 1 }}>
      <View style={{ alignItems: 'center', gap: 6, opacity: busy ? 0.5 : 1 }}>
        <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: tone ?? c.surface, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={24} color={tone ? c.onInk : c.ink} /></View>
        <Text maxFontSizeMultiplier={FIXED_TEXT} style={{ color: c.text, fontSize: 13, fontWeight: '600', textAlign: 'center' }}>{label}</Text>
      </View>
    </Pressy>
  );
}

function Pager({ cards, at, setAt }: { cards: CardJson[]; at: number; setAt: (i: number) => void }) {
  const nav = useNav();
  const { c } = useTheme();
  const [w, setW] = useState(0);
  const list = useRef<ScrollViewInstance>(null);
  const face = Math.min(w, 380), gap = space.m;
  const step = face + gap;
  // folded, opened, turned or made again: the same card stays in front at its new size
  const front = useRef(at), sized = useRef(0);
  useEffect(() => { front.current = at; }, [at]);
  useEffect(() => { if (w && (sized.current || front.current)) list.current?.scrollTo({ x: front.current * step, animated: false }); sized.current = w; }, [w, step]);
  return (
    <View style={{ gap: space.m }} onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}>
      {w ? <ScrollView keyboardShouldPersistTaps="handled" ref={list} horizontal showsHorizontalScrollIndicator={false} snapToInterval={step} decelerationRate="fast" contentContainerStyle={{ gap, paddingHorizontal: (w - face) / 2 }} scrollEventThrottle={32}
        onScroll={(e) => { if (sized.current !== w || Math.abs(e.nativeEvent.layoutMeasurement.width - w) > 1) return; const i = Math.max(0, Math.min(cards.length - 1, Math.round(e.nativeEvent.contentOffset.x / step))); if (i !== at) setAt(i); }}>
        {cards.map((k) => <Pressable key={k.id} accessibilityRole="button" accessibilityLabel={`Open ${k.nickname}`} onPress={() => nav.push('AccountCards', { focus: k.id })} style={{ width: face }}><CardFace c={k} width={face} /></Pressable>)}
      </ScrollView> : <View style={{ height: 200 }} />}
      {cards.length > 1 ? <View accessibilityLabel={`Card ${at + 1} of ${cards.length}`} accessible style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }}>{cards.map((k, i) => <View key={k.id} style={{ width: i === at ? 18 : 7, height: 7, borderRadius: 4, backgroundColor: i === at ? c.ink : c.surface }} />)}</View> : null}
    </View>
  );
}

function Body({ d, reload }: { d: Home; reload: () => Promise<void> }) {
  const nav = useNav();
  const { c } = useTheme();
  const { columns } = useLayout();
  const [at, setAt] = useState(0);
  const { busy, run, note } = useRun(reload);
  const toNext = d.next_tier_cents ? Math.max(d.next_tier_cents - d.spend_90d_cents, 0) : 0;
  const cards = d.cards ?? [], recent = d.recent ?? [];
  const k = cards[Math.min(at, cards.length - 1)];
  // A page that is up while its room changes (the phone opens or folds, or the page beside it closes) keeps the first flex it was given
  // (React Native 0.88): so widths here, and a key on the row below, which makes the columns and the card strip again.
  const left = (
    <View style={{ gap: space.l, width: columns ? '50%' : '100%', flexShrink: 1 }}>
      {cards.length ? <Pager cards={cards} at={Math.min(at, cards.length - 1)} setAt={setAt} /> : <Box><Empty title="Your first card is being made" body="It shows up here in a few seconds." /></Box>}
      <View accessible accessibilityLabel={`Available ${usd(d.balance_cents)}, pending ${usd(d.pending_cents)}`} style={{ alignItems: 'center', gap: 2 }}>
        <Text style={{ color: c.text2, fontSize: type.small }}>Available</Text>
        <Text adjustsFontSizeToFit numberOfLines={1} style={{ color: c.text, fontSize: 40, fontWeight: '800' }}>{usd(d.balance_cents)}</Text>
        <Text style={{ color: c.text2, fontSize: type.small, textAlign: 'center' }}>{`Pending ${usd(d.pending_cents)}`}</Text>
      </View>
      <Acts><View style={{ flexDirection: 'row', gap: space.s }}>
        <Round icon="plus" label="Top up" tone={c.ink} onPress={() => nav.push('AccountTopup')} />
        {k?.status === 'frozen' ? <Round icon="snow" label="Unfreeze" onPress={() => nav.push('AccountCards', { focus: k.id })} />
          : <Round icon="snow" label="Freeze" busy={busy || k?.status !== 'active'} onPress={() => { if (k) { firm(); void run(() => acct.act('card_freeze', { card: k.id })); } }} />}
        <Round icon="eye" label="Details" busy={!k || !made(k.status)} onPress={() => { if (k) nav.push('AccountCardsItemReveal', { id: k.id }); }} />
        <Round icon="sliders" label="Limits" busy={!k || !made(k.status)} onPress={() => { if (k) nav.push('AccountCards', { focus: k.id, open: 'limits' }); }} />
      </View></Acts>
      {cards.length > 1 && cards.some((x) => x.status === 'active') ? <Button title="Freeze all cards" kind="quiet" icon="snow" busy={busy} onPress={() => { firm(); return run(() => acct.act('card_freeze')); }} /> : null}
      {note}
      <FirstSteps d={d} />
      <Row title={`${pts(d.points_available)} points`} detail={`Worth ${usd(d.points_value_cents)} · ${d.tier_name}`} lead={<Dot icon="star" tone={c.accent} />} onPress={() => nav.push('AccountRewards')} />
      {d.next_tier ? <Bar value={d.spend_90d_cents} max={d.next_tier_cents ?? 1} text={`${usd(d.spend_90d_cents)} spent in 90 days. ${toNext > 0 ? `${usd(toNext)} more for ${d.next_tier_name}.` : `You qualify for ${d.next_tier_name}.`}`} /> : null}
    </View>
  );
  const right = (
    <View style={{ gap: space.m, width: columns ? '50%' : '100%', flexShrink: 1 }}>
      <Section title="Recent payments">
        {recent.length ? <><Payments rows={recent} /><Button title="All payments" kind="quiet" onPress={() => nav.push('AccountTransactions')} /></>
          : <Empty title="No payments yet" body="Top up, then your first payment shows up here in seconds." />}
      </Section>
    </View>
  );
  return (
    <View style={{ gap: space.l }}>
      {(d.threeds ?? []).map((x) => <Approve key={x.id} x={x} reload={reload} />)}
      {d.deposit ? <Row title={`${d.deposit.amount} is on its way`} lead={<Dot icon="coin" />} detail={d.deposit.status === 'held' ? 'It is on hold and safe. A person checks it.' : d.deposit.status === 'needs_ok' ? 'It needs your answer.' : `${d.deposit.confirmations} of ${d.deposit.needed} confirmations`} onPress={() => nav.push('AccountTopup')} /> : null}
      <Banners d={d} />
      <View key={columns ? 'two' : 'one'} style={{ flexDirection: columns ? 'row' : 'column', gap: columns ? space.xl : space.l }}>{left}{right}</View>
      <Help open={d.open_cases} />
      <Hint>{`The only fee is ${d.fee_bps / 100}% on each top-up, shown before you send. No PiggyBank fees on spending.`}</Hint>
      <Safety />
    </View>
  );
}

/** The four things a new account does first, as on the site. It goes away once all are done. */
function FirstSteps({ d }: { d: Home }) {
  const nav = useNav();
  const { c } = useTheme();
  const steps: Array<[boolean, string, string]> = [[d.pin_set, 'Set your 6-digit PIN', 'AccountSecurity'], [d.recovery_left > 0, 'Save your recovery codes', 'AccountSecurity'], [!!d.email, 'Add an email address', 'Settings'], [d.funded !== false, 'Make your first top-up', 'AccountTopup']];
  const done = steps.filter(([ok]) => ok).length;
  return done === steps.length ? null : <Section title={`First steps: ${done} of ${steps.length} done`}><View>{steps.map(([ok, name, to], i) => <Row key={name} title={name} lead={ok ? <Dot icon="check" tone={c.ok} /> : <Dot letter={String(i + 1)} />} state={ok ? 'Done' : undefined} tone="ok" onPress={ok ? undefined : () => nav.push(to)} />)}</View></Section>;
}

/** Payments under their day: the shop, what kind, the amount, and apart from it what became of it. */
export function Payments({ rows }: { rows: TxJson[] }) {
  const nav = useNav();
  const { c } = useTheme();
  return <View>{byDay(rows).map((g) => <View key={g.day}><Text accessibilityRole="header" style={{ color: c.text2, fontSize: type.small, fontWeight: '700', paddingTop: space.m }}>{g.day}</Text>{g.rows.map((t) => { const s = txState(t); return <Row key={t.id} title={t.merchant} lead={<Dot letter={t.merchant} tone={s.tone === 'bad' ? c.bad : undefined} />} detail={t.decline?.reason ?? t.category} trailing={usd(t.amount_cents)} state={s.text} tone={s.tone} onPress={() => nav.push('AccountTransactionsItem', { id: t.id })} />; })}</View>)}</View>;
}

/** A shop asks whether this payment is really theirs. It closes by itself when the time is up. */
function Approve({ x, reload }: { x: Home['threeds'][number]; reload: () => Promise<void> }) {
  const now = useNow(), t = left(x.expires_at, now);
  const { busy, run, note } = useRun(reload);
  if (!t) return null;
  return <Box><H2>Is this you?</H2><P>{`${usd(x.cents)} at ${x.merchant}. This check closes in ${t}.`}</P><Button title="Yes, approve" busy={busy} onPress={() => run(() => acct.act('threeds', { id: x.id, approve: true }))} /><Button title="No, decline" kind="quiet" busy={busy} onPress={() => run(() => acct.act('threeds', { id: x.id, approve: false }))} />{note}</Box>;
}

// What needs the person, one line each: a case, a pause, the PIN, details to check (REQ-029), the test issuer.
function Banners({ d }: { d: Home }) {
  const nav = useNav();
  const { test } = useAuth();
  const [checks, setChecks] = useState<DataChecks | null>(null);
  const [shut, setShut] = useState(false);
  useEffect(() => { void acct.dataChecks().then((r) => { if (r.ok) setChecks(r.data); }); }, []);
  const lines = checkLines(checks, d.pin_set);
  const act = (title: string, name: string) => <Button title={title} kind="quiet" onPress={() => nav.push(name)} />;
  return (
    <>
      {test ? <Note kind="ok">Test cards: the money, cards and payments here are samples.</Note> : null}
      {d.restricted ? <><Note kind="warn">Your account has an open case and your cards are paused. Your balance is safe.</Note>{act('See what happens next', 'AccountCases')}</> : null}
      {d.pause_until && !d.restricted ? <><Note kind="warn">{`Your cards are paused until ${day(d.pause_until)}.`}</Note>{act('End the pause', 'AccountCards')}</> : null}
      {d.grace_until && future(d.grace_until) ? <><Note kind="warn">{`Your tier changes on ${day(d.grace_until)} unless your 90-day spend gets back up. Your points stay yours.`}</Note>{act('Details', 'AccountTier')}</> : null}
      {lines.length && !shut ? <Note kind={lines.some((l) => l.blocking) ? 'bad' : 'warn'} onClose={() => setShut(true)}>{lines.map((l) => l.text).join('\n')}</Note> : null}
    </>
  );
}

// The support box, as on the site's account page, with the ways to see how the service is doing.
function Help({ open }: { open: number }) {
  const nav = useNav();
  const { go } = useAuth();
  const [body, setBody] = useState('');
  const { busy, run, note, setMsg } = useRun(async () => setBody(''));
  const send = () => { if (body.trim().length < 3) { setMsg({ kind: 'bad', text: 'Write your question first.' }); return; } return run(() => api.support(body.trim()).then((r) => (r.ok ? { ok: true as const, data: { say: 'Sent. Our team will reply here and by email.' } } : r))); };
  const page = (name: string, path: string) => () => go({ k: 'go', portal: 'explore', tab: 'home', name, params: { path } });
  return (
    <Reveal>
      <Section title="Help">
        {open > 0 ? <Row title={`${open} open ${open === 1 ? 'case' : 'cases'}`} detail="A person replies within the time shown" onPress={() => nav.push('AccountCases')} /> : null}
        <Field label="Ask support" value={body} onChangeText={setBody} multiline maxLength={4000} placeholder="Your card, a top-up, an order" style={{ minHeight: 80, textAlignVertical: 'top' }} />
        <Button title="Send to support" kind="quiet" icon="chat" busy={busy} onPress={send} />
        {note}
        <Row title="Your messages" detail="What you wrote and our answers" onPress={() => nav.push('Support')} />
        <Row title="Open Telegram" detail="Your card in our bot" onPress={() => { Linking.openURL('https://piggybank.cards/go/telegram').catch(() => {}); }} />
        <Row title="Service status" detail="Card payments, top-ups, the bot and the website" onPress={page('Status', '/status')} />
        <Row title="Transparency" detail="Fees, custody and support times in numbers" onPress={page('Transparency', '/transparency')} />
      </Section>
    </Reveal>
  );
}
