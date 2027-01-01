import { useState } from 'react';
import { Text } from 'react-native';
import { Button, Card, Empty, Field, H2, P, Row, Said } from '../../ui/ui';
import { Fold } from '../../ui/Fold';
import { PickField } from '../../ui/pickers';
import { type, useTheme } from '../../ui/theme';
import { acct } from '../../account-api';
import { longDay, networkName, type Business } from '../../account';
import { waited } from '../../desk';
import { shareFile } from '../../share';
import { num, typed } from '../../shared/sums';
import { useOpen } from '../public/store';
import { Choice, Hint, Page, Section, useRun } from './parts';
import { Acts } from '../../ui/readonly';

// Business (partner businesses only), in the site's order: who waits for a price, sales by month, earlier requests, invoices, offers.
type Req = Business['home']['requests'][number];
type Offer = Business['home']['offers'][number];
const routeName = (r: string) => { const [t, n] = r.split('/'); return `${t} on ${networkName(n)}`; };
export function AccountBusiness() {
  return <Page title="Business" load={() => acct.business()}>{(d, reload) => <Body d={d} reload={reload} />}</Page>;
}
function Body({ d, reload }: { d: Business; reload: () => Promise<void> }) {
  const { home: h, invoices } = d, open = useOpen(), [told, setTold] = useState('');   // the card of a request goes once it is answered, so the answer stands above the list
  if (h.businesses.length === 0) return <Empty title="No business on this account" body="This page is for partner businesses. Ask PiggyBank to add your email to your business." />;
  const wait = h.requests.filter((r) => r.status === 'requested').sort((x, y) => x.created_at.localeCompare(y.created_at)), rest = h.requests.filter((r) => r.status !== 'requested');
  return (
    <>
      <H2>{h.businesses.map((b) => b.name).join(', ')}</H2>
      <Hint>You see only your own business's offers and requests. Cardholder emails are masked.</Hint>
      <Button title="How this page works" kind="quiet" onPress={() => open('/guide')} />
      <Section title={`Waiting for your price${wait.length ? ` (${wait.length})` : ''}`}>
        {told ? <Said ok>{told}</Said> : null}
        {wait.length === 0 ? <Hint>Nobody is waiting. New requests show here, the longest wait first.</Hint> : wait.map((r) => <Waiting key={r.id} r={r} routes={h.routes} reload={reload} told={setTold} />)}
      </Section>
      {d.sales ? <Section title="Sales">
        {d.sales.length === 0 ? <Hint>Your months show here after the first paid order.</Hint> : <Card>{d.sales.map((m) => <Row key={m.month} title={m.label} trailing={m.totals} state={`${m.orders} paid ${m.orders === 1 ? 'order' : 'orders'}`} />)}</Card>}
      </Section> : null}
      {rest.length ? <Fold title={`Earlier requests (${rest.length})`}>{() => rest.map((r) => <Card key={r.id}><Lines r={r} /></Card>)}</Fold> : null}
      <Section title="Invoices">{invoices.length === 0 ? <Hint>An invoice is issued when an order is paid.</Hint> : invoices.map((i) => <Invoice key={i.id} i={i} pdf={!!d.sales} />)}</Section>
      <Section title="Your offers">
        {h.offers.map((o) => <OfferCard key={o.id} o={o} reload={reload} />)}
        <Acts><NewOffer businesses={h.businesses} reload={reload} /></Acts>
      </Section>
      <Hint>{`Embed your offers: an iframe to /widget/${h.businesses[0]!.slug} works on the sites PiggyBank listed for you.`}</Hint>
    </>
  );
}
/** What was asked: who, how long ago, the dates and budget, and the person's own words. */
function Lines({ r }: { r: Req }) {
  return (
    <>
      <H2>{r.offer}</H2>
      <Hint>{`${r.who ?? 'A cardholder'} · ${r.status === 'requested' ? `waiting ${waited(r.created_at)}` : `${r.status}, ${longDay(r.created_at)}`}${r.pay_amount ? ` · ${Number(r.pay_amount).toFixed(6)} ${routeName(`${r.token ?? ''}/${r.network ?? ''}`)}` : ''}`}</Hint>
      {r.details ? <P>{r.details}</P> : null}
      {r.note ? <P>{r.note}</P> : null}
      {r.asks?.map((a) => <P key={a.id}>{`You asked: ${a.question}\n${a.answer ? `Answer: ${a.answer}` : 'No answer yet. We remind the person.'}`}</P>)}
      {r.decline_reason ? <Hint>{`Your reason: ${r.decline_reason}`}</Hint> : null}
    </>
  );
}
function Waiting({ r, routes, reload, told }: { r: Req; routes: string[]; reload: () => Promise<void>; told: (s: string) => void }) {
  const [question, setQuestion] = useState(''), [why, setWhy] = useState('');
  const [amount, setAmount] = useState(''), [route, setRoute] = useState(routes[0] ?? '');
  const x = useRun(reload), n = typed(amount);
  const send = async () => { if (!(n > 0)) return x.setMsg({ kind: 'bad', text: 'Check: Your price.' }); if (await x.run(() => acct.businessAct({ action: 'quote', request: r.id, amount: n, route }))) told('Quote sent to the cardholder.'); };
  return (
    <Card>
      <Lines r={r} />
      {r.promo_code ? <Hint>{`Promo code ${r.promo_code} is on this request: its discount comes off the price you enter.`}</Hint> : null}
      {routes.length ? <>
        <Field label="Your price" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" maxLength={12} />
        <Acts><PickField label="Paid in" value={route} options={routes.map((k) => [k, routeName(k)] as [string, string])} onChange={setRoute} /></Acts>
        <Button title={n > 0 ? `Send quote for ${num(n)} ${route.split('/')[0]}` : 'Send quote'} busy={x.busy} onPress={send} />
        {!r.asks?.some((a) => !a.answer) && (r.asks?.length ?? 0) < 3 ? <Acts><Fold title="Ask a question">{(close) => <><Field label="What do you need to know?" value={question} onChangeText={setQuestion} multiline maxLength={500} placeholder="How many people, and which dates?" style={{ minHeight: 80, textAlignVertical: 'top' }} />
          <Button title="Send question" busy={x.busy} onPress={async () => { if (question.trim().length < 5) return x.setMsg({ kind: 'bad', text: 'Check: What do you need to know? (5 letters or more)' }); if (await x.run(() => acct.businessAct({ action: 'ask', request: r.id, text: question.trim() }))) { setQuestion(''); close(); } }} /></>}</Fold></Acts> : null}
        <Acts><Fold title="Decline">{(close) => <><P>The cardholder is told that you cannot take this request.</P><Field label="Reason for the cardholder (optional)" value={why} onChangeText={setWhy} maxLength={200} placeholder="Full on those dates" /><Button title="Yes, decline" busy={x.busy} onPress={async () => { if (await x.run(() => acct.businessAct({ action: 'decline', request: r.id, text: why.trim() }))) { told('Declined.'); close(); } }} /></>}</Fold></Acts>
      </> : <Hint>No receiving address is set yet, so a quote cannot be sent. PiggyBank sets it.</Hint>}
      {x.note}
    </Card>
  );
}
function Invoice({ i, pdf }: { i: Business['invoices'][number]; pdf: boolean }) {
  const { c } = useTheme(), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const get = async () => { setBusy(true); setErr(''); const r = await acct.businessInvoice(i.id); const bad = r.ok ? await shareFile(r.data) : r.error; setBusy(false); if (bad) setErr(bad); };
  return (
    <Card>
      <H2>{i.number}</H2>
      <Hint>{`${longDay(i.issued_at)} · ${i.buyer ?? 'A cardholder'} · ${i.description}`}</Hint>
      <Text style={{ color: c.text, fontSize: type.h3, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{`${Number(i.total).toFixed(2)} ${i.token}`}</Text>
      {pdf ? <Button title="Download PDF" reads kind="quiet" busy={busy} onPress={get} /> : null}
      {err ? <Said ok={false}>{err}</Said> : null}
    </Card>
  );
}
function OfferFields({ title, summary, set }: { title: string; summary: string; set: (k: 'title' | 'summary', v: string) => void }) {
  return <><Field label="Title" value={title} onChangeText={(v) => set('title', v)} maxLength={100} /><Field label="What the cardholder gets" value={summary} onChangeText={(v) => set('summary', v)} multiline maxLength={400} style={{ minHeight: 80, textAlignVertical: 'top' }} /></>;
}
const missing = (v: { title: string; summary: string }) => { const m = [v.title.trim().length < 3 && 'Title (3 letters or more)', v.summary.trim().length < 10 && 'What the cardholder gets (10 letters or more)'].filter(Boolean); return m.length ? `Check: ${m.join(', ')}.` : ''; };
function OfferCard({ o, reload }: { o: Offer; reload: () => Promise<void> }) {
  const [v, setV] = useState({ title: o.title, summary: o.summary }), x = useRun(reload), e = useRun(reload);
  return (
    <Card>
      <H2>{`${o.title}${o.active ? '' : ' (hidden)'}`}</H2><P>{o.summary}</P>
      <Acts><Fold title="Edit this offer">{(close) => <><OfferFields {...v} set={(k, t) => setV((s) => ({ ...s, [k]: t }))} /><Button title="Save offer" busy={e.busy} onPress={async () => { const m = missing(v); if (m) return e.setMsg({ kind: 'bad', text: m }); if (await e.run(() => acct.businessAct({ action: 'offer', id: o.id, title: v.title.trim(), summary: v.summary.trim() }))) close(); }} />{e.note}</>}</Fold></Acts>
      <Button title={o.active ? 'Hide offer' : 'Show offer'} kind="quiet" busy={x.busy} onPress={() => x.run(() => acct.businessAct({ action: 'offer', id: o.id, active: !o.active }))} />
      {x.note}
    </Card>
  );
}
function NewOffer({ businesses, reload }: { businesses: Business['home']['businesses']; reload: () => Promise<void> }) {
  const [biz, setBiz] = useState(businesses[0]!.id), [v, setV] = useState({ title: '', summary: '' });
  const x = useRun(async () => { setV({ title: '', summary: '' }); await reload(); });
  return (
    <Card>
      <H2>New offer</H2>
      {businesses.length > 1 ? <Choice value={biz} options={businesses.map((b) => [b.id, b.name] as [string, string])} onChange={setBiz} /> : null}
      <OfferFields {...v} set={(k, t) => setV((s) => ({ ...s, [k]: t }))} />
      <Button title="Add offer" busy={x.busy} onPress={() => { const m = missing(v); if (m) return x.setMsg({ kind: 'bad', text: m }); void x.run(() => acct.businessAct({ action: 'offer', business_id: biz, title: v.title.trim(), summary: v.summary.trim() })); }} />
      {x.note}
    </Card>
  );
}
