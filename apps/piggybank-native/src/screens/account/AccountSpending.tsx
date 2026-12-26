import { useState } from 'react';
import { Text, View } from 'react-native';
import { Card, Empty, Pressy, Row } from '../../ui/ui';
import { FIXED_TEXT, radius, space, type, useTheme } from '../../ui/theme';
import { acct } from '../../account-api';
import { useNav } from '../../nav';
import { kinds, spendChange, usd, type Spend } from '../../account';
import { monthName } from '../../dates';
import { Hint, Page, Section } from './parts';

// Spending by month: twelve months to choose from, the kinds of shop, where the most went, and the fees of the year.
export function AccountSpending({ month: first = '' }: { month?: string }) {
  const [month, setMonth] = useState(first);
  return <Page title="Spending" load={() => acct.spend(month)} deps={[month]}>{(s) => <Body s={s} pick={setMonth} />}</Page>;
}
const TALL = 130;
/** All twelve months side by side, as on the site: a tap on a column shows that month. */
function Months({ s, pick }: { s: Spend; pick: (m: string) => void }) {
  const { c } = useTheme();
  const max = Math.max(...s.months.map((x) => x.cents), 1);
  return (
    <View accessibilityRole="radiogroup" style={{ flexDirection: 'row' }}>
      {s.months.map((x) => { const on = x.month === s.month; return (
        <Pressy key={x.month} role="radio" selected={on} label={`${monthName(x.month)}: ${usd(x.cents)}`} onPress={() => pick(x.month)} style={{ flex: 1 }}>
          <View style={{ alignItems: 'center', gap: space.xs }}>
            <View style={{ height: TALL, width: '72%', maxWidth: 40, justifyContent: 'flex-end' }}><View style={{ height: Math.max(3, Math.round((x.cents / max) * TALL)), borderRadius: radius.pad, backgroundColor: on ? c.ink : c.line }} /></View>
            <Text maxFontSizeMultiplier={FIXED_TEXT} style={{ color: on ? c.text : c.text2, fontSize: type.small, fontWeight: on ? '800' : '500' }}>{monthName(x.month).slice(0, 1)}</Text>
          </View>
        </Pressy>); })}
    </View>
  );
}
/** The kinds of shop: one bar of the month in its parts, then a line for each with the same colour. */
function Kinds({ s }: { s: Spend }) {
  const { c } = useTheme();
  const parts = kinds(s.categories.filter((x) => x.cents > 0));
  return (
    <Card>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', height: 12, gap: 2, borderRadius: radius.pad, overflow: 'hidden' }}>{parts.map((p) => <View key={p.name} style={{ flexGrow: p.cents, flexBasis: 0, minWidth: 3, backgroundColor: p.colour }} />)}</View>
      {parts.map((p) => <View key={p.name} accessible style={{ flexDirection: 'row', gap: space.m, alignItems: 'flex-start' }}>
        <View style={{ width: 12, height: 12, borderRadius: 3, marginTop: 5, backgroundColor: p.colour }} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}><Text style={{ color: c.text, fontSize: type.body, lineHeight: 22 }}>{p.name}</Text><Text style={{ color: c.text2, fontSize: type.small, lineHeight: 18 }}>{[`${Math.round((p.cents / Math.max(s.total_cents, 1)) * 100)}%`, spendChange(p.cents, p.before)].filter(Boolean).join(' · ')}</Text></View>
        <Text style={{ color: c.text, fontSize: type.body, lineHeight: 22, fontWeight: '700' }}>{usd(p.cents)}</Text>
      </View>)}
    </Card>
  );
}
function Body({ s, pick }: { s: Spend; pick: (m: string) => void }) {
  const { c } = useTheme();
  const nav = useNav();
  const now = s.categories.some((x) => x.cents > 0), gone = s.categories.filter((x) => x.cents === 0);
  return (
    <>
      <Card>
        <Text style={{ color: c.text2, fontSize: type.small }}>{monthName(s.month)}</Text>
        <Text adjustsFontSizeToFit numberOfLines={1} style={{ color: c.text, fontSize: type.display, fontWeight: '800' }}>{usd(s.total_cents)}</Text>
        <Hint>{`${s.count} ${s.count === 1 ? 'payment' : 'payments'}. ${spendChange(s.total_cents, s.previous_cents)}`}</Hint>
        <Text style={{ color: c.text, fontSize: type.body, fontWeight: '700' }}>Twelve months. Pick one to see it.</Text>
        <Months s={s} pick={pick} />
      </Card>
      <Section title="By kind of shop">
        {now ? <Kinds s={s} /> : <Empty title={`Nothing was paid in ${monthName(s.month)}.`} />}
        {gone.length ? <Hint>{`Paid the month before, not in this one: ${gone.map((x) => `${x.category} ${usd(x.previous_cents)}`).join(', ')}.`}</Hint> : null}
      </Section>
      {s.merchants.length ? <Section title="Where the most went">{s.merchants.map((m) => <Row key={m.merchant} title={m.merchant} detail={`${m.count} ${m.count === 1 ? 'payment' : 'payments'}`} trailing={usd(m.cents)} onPress={() => nav.push('AccountTransactions', { q: m.merchant })} />)}</Section> : null}
      <Section title={`Fees in ${s.fee_year}`}><Card><Text style={{ color: c.text, fontSize: type.h1, fontWeight: '800' }}>{usd(s.fees_year_cents)}</Text><Hint>The funding fee on your top-ups is the only fee.</Hint></Card></Section>
    </>
  );
}
