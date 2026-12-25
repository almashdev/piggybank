import { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View, type ScrollViewInstance } from 'react-native';
import { Card, Empty, Pressy, Row } from '../../ui/ui';
import { FIXED_TEXT, radius, space, type, useTheme } from '../../ui/theme';
import { acct } from '../../account-api';
import { useNav } from '../../nav';
import { spendChange, usd, type Spend } from '../../account';
import { monthName } from '../../dates';
import { Bar, Hint, Page, Section } from './parts';

// Spending by month: twelve months to choose from, the kinds of shop, where the most went, and the fees of the year.
export function AccountSpending() {
  const [month, setMonth] = useState('');
  return <Page title="Spending" load={() => acct.spend(month)} deps={[month]}>{(s) => <Body s={s} pick={setMonth} />}</Page>;
}
const LEAST = 48, TALL = 130;
function Months({ s, pick }: { s: Spend; pick: (m: string) => void }) {
  const { c } = useTheme();
  const list = useRef<ScrollViewInstance>(null);
  const max = Math.max(...s.months.map((x) => x.cents), 1), at = s.months.findIndex((x) => x.month === s.month);
  const [w, setW] = useState(0);
  // whole months only: a column grows so that none is cut at the edge
  const col = w ? w / Math.min(Math.floor(w / LEAST), s.months.length) : LEAST;
  // the chosen month stands in view, at the right end when it is the newest
  useEffect(() => { if (w) list.current?.scrollTo({ x: Math.max(0, (at + 1) * col - w), animated: false }); }, [w, at, col]);
  return (
    <ScrollView ref={list} horizontal showsHorizontalScrollIndicator={false} accessibilityRole="radiogroup" onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {s.months.map((x) => { const on = x.month === s.month; return (
        <Pressy key={x.month} role="radio" selected={on} label={`${monthName(x.month)}: ${usd(x.cents)}`} onPress={() => pick(x.month)}>
          <View style={{ width: col, alignItems: 'center', gap: space.xs }}>
            <View style={{ height: TALL, justifyContent: 'flex-end' }}><View style={{ width: 28, height: Math.max(3, Math.round((x.cents / max) * TALL)), borderRadius: radius.pad, backgroundColor: on ? c.ink : c.line }} /></View>
            <Text maxFontSizeMultiplier={FIXED_TEXT} style={{ color: on ? c.text : c.text2, fontSize: type.small, fontWeight: on ? '800' : '500' }}>{monthName(x.month).slice(0, 3)}</Text>
          </View>
        </Pressy>); })}
    </ScrollView>
  );
}
function Body({ s, pick }: { s: Spend; pick: (m: string) => void }) {
  const { c } = useTheme();
  const nav = useNav();
  const now = s.categories.filter((x) => x.cents > 0), gone = s.categories.filter((x) => x.cents === 0);
  return (
    <>
      <Card>
        <Text style={{ color: c.text2, fontSize: type.small }}>{monthName(s.month)}</Text>
        <Text adjustsFontSizeToFit numberOfLines={1} style={{ color: c.text, fontSize: type.display, fontWeight: '800' }}>{usd(s.total_cents)}</Text>
        <Hint>{`${s.count} ${s.count === 1 ? 'payment' : 'payments'}. ${spendChange(s.total_cents, s.previous_cents)}`}</Hint>
        <Months s={s} pick={pick} />
      </Card>
      <Section title="By kind of shop">
        {now.length ? now.map((x) => <Bar key={x.category} value={x.cents} max={Math.max(...now.map((y) => y.cents), 1)} text={`${x.category} ${usd(x.cents)}, ${Math.round((x.cents / Math.max(s.total_cents, 1)) * 100)}%. ${spendChange(x.cents, x.previous_cents)}`} />) : <Empty title={`Nothing was paid in ${monthName(s.month)}.`} />}
        {gone.length ? <Hint>{`Paid the month before, not in this one: ${gone.map((x) => `${x.category} ${usd(x.previous_cents)}`).join(', ')}.`}</Hint> : null}
      </Section>
      {s.merchants.length ? <Section title="Where the most went">{s.merchants.map((m) => <Row key={m.merchant} title={m.merchant} detail={`${m.count} ${m.count === 1 ? 'payment' : 'payments'}`} trailing={usd(m.cents)} onPress={() => nav.push('AccountTransactions', { q: m.merchant })} />)}</Section> : null}
      <Section title={`Fees in ${s.fee_year}`}><Card><Text style={{ color: c.text, fontSize: type.h1, fontWeight: '800' }}>{usd(s.fees_year_cents)}</Text><Hint>The funding fee on your top-ups is the only fee.</Hint></Card></Section>
    </>
  );
}
