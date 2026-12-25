import { useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Empty, Field, H2, P, Row } from '../../ui/ui';
import { space } from '../../ui/theme';
import { acct } from '../../account-api';
import { day, networkName, type Business } from '../../account';
import { Choice, Hint, Page, Section, useRun } from './parts';

// Business (partner businesses only): requests (quote or decline), invoices, offers (show, hide, add).
export function AccountBusiness() {
  return <Page title="Business" load={() => acct.business()}>{(d, reload) => <Body d={d} reload={reload} />}</Page>;
}
function Body({ d, reload }: { d: Business; reload: () => Promise<void> }) {
  const { home: h, invoices } = d;
  const [biz, setBiz] = useState(h.businesses[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const add = useRun(async () => { setTitle(''); setSummary(''); await reload(); });
  const off = useRun(reload);
  if (h.businesses.length === 0) return <Empty title="No business on this account" body="This page is for partner businesses. Ask PiggyBank to add your email to your business." />;
  return (
    <>
      <H2>{h.businesses.map((b) => b.name).join(', ')}</H2>
      <Hint>You see only your own business's offers and requests. Cardholder emails are masked.</Hint>
      <Section title="Requests">
        {h.requests.length === 0 ? <Hint>No requests yet.</Hint> : h.requests.map((r) => <Request key={r.id} r={r} routes={h.routes} reload={reload} />)}
      </Section>
      <Section title="Invoices">
        {invoices.length === 0 ? <Hint>An invoice is issued when an order is paid.</Hint> : invoices.map((i) => <Row key={i.id} title={`${i.number} · ${i.description}`} detail={`${day(i.issued_at)} · ${i.buyer}`} trailing={`${Number(i.total).toFixed(2)} ${i.token}`} />)}
      </Section>
      <Section title="Your offers">
        {h.offers.map((o) => <Card key={o.id}><H2>{o.title}</H2><P>{o.summary}</P>
          <Button title={o.active ? 'Hide offer' : 'Show offer'} kind="quiet" busy={off.busy} onPress={() => off.run(() => acct.businessAct({ action: 'offer', id: o.id, active: !o.active }))} /></Card>)}
        {off.note}
        <Card>
          <H2>New offer</H2>
          {h.businesses.length > 1 ? <Choice value={biz} options={h.businesses.map((b) => [b.id, b.name] as [string, string])} onChange={setBiz} /> : null}
          <Field label="Title" value={title} onChangeText={setTitle} maxLength={100} />
          <Field label="What the cardholder gets" value={summary} onChangeText={setSummary} multiline maxLength={400} style={{ minHeight: 80, textAlignVertical: 'top' }} />
          <Button title="Add offer" busy={add.busy} onPress={() => add.run(() => acct.businessAct({ action: 'offer', business_id: biz, title, summary }))} />
          {add.note}
        </Card>
      </Section>
      <Hint>{`Embed your offers: an iframe to /widget/${h.businesses[0]!.slug} works on the sites PiggyBank listed for you.`}</Hint>
    </>
  );
}
function Request({ r, routes, reload }: { r: Business['home']['requests'][number]; routes: string[]; reload: () => Promise<void> }) {
  const [amount, setAmount] = useState('');
  const [route, setRoute] = useState(routes[0] ?? '');
  const x = useRun(reload);
  return (
    <Card>
      <H2>{r.offer}</H2>
      <Hint>{`${r.who ?? 'A cardholder'} · ${r.status}${r.pay_amount ? ` · ${Number(r.pay_amount).toFixed(6)} ${r.token} on ${networkName(r.network)}` : ''}`}</Hint>
      {r.note ? <P>{r.note}</P> : null}
      {r.status === 'requested' && r.promo_code ? <Hint>{`Promo code ${r.promo_code} is on this request: its discount comes off the price you enter.`}</Hint> : null}
      {r.status === 'requested' ? (routes.length ? <View style={{ gap: space.s }}>
        <Field label="Price" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="Price" />
        <Choice value={route} options={routes.map((x2) => [x2, x2.replace(/\/(.*)/, (_, n: string) => ` on ${networkName(n)}`)] as [string, string])} onChange={setRoute} />
        <Button title="Send quote" busy={x.busy} onPress={() => x.run(() => acct.businessAct({ action: 'quote', request: r.id, amount: Number(amount), route }))} />
        <Button title="Decline" kind="quiet" busy={x.busy} onPress={() => x.run(() => acct.businessAct({ action: 'decline', request: r.id }))} /></View>
        : <Hint>No receiving address is set yet, so a quote cannot be sent. PiggyBank sets it.</Hint>) : null}
      {x.note}
    </Card>
  );
}
