import { useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Empty, Field, H2, Note, P, Reveal } from '@almash/kit/native-app/ui';
import { space } from '@almash/kit/native-app/theme';
import { acct } from '../../account-api';
import { useNav } from '../../nav';
import { at, type Concierge, type Offer, type Req } from '../../account';
import { Choice, CopyButton, Hint, Kv, Page, Section, Status, useRun } from './parts';

// Concierge: offers from partner businesses, your requests and their quotes (send exactly this amount to this address),
// promo codes, the invoice once paid, and a review. The amount is the match key, so it is shown whole.
export function AccountConcierge() {
  return <Page title="Offers for cardholders" load={() => acct.concierge()}>{(d, reload) => <Body d={d} reload={reload} />}</Page>;
}
function Body({ d, reload }: { d: Concierge; reload: () => Promise<void> }) {
  return (
    <>
      {!d.on ? <Card><H2>Concierge opens soon</H2><P>Offers from partner businesses will be listed here.</P></Card> : null}
      {d.mine.length ? <Section title="Your requests">{d.mine.map((r, i) => <Reveal key={r.id} i={i}><Request r={r} d={d} reload={reload} /></Reveal>)}</Section> : null}
      {d.on ? <Section title="Offers">{d.offers.length === 0 ? <Empty title="No offers right now" /> : d.offers.map((o) => <OfferCard key={o.id} o={o} reload={reload} />)}</Section> : null}
    </>
  );
}
function OfferCard({ o, reload }: { o: Offer; reload: () => Promise<void> }) {
  const [note, setNote] = useState('');
  const x = useRun(async () => { setNote(''); await reload(); });
  return (
    <Card><H2>{o.title}</H2><Hint>{o.business}</Hint><P>{o.summary}</P>
      <Field label="Anything the business should know (optional)" value={note} onChangeText={setNote} maxLength={2000} />
      <Button title="Ask for this offer" busy={x.busy} onPress={() => x.run(() => acct.conciergeAct({ action: 'request', offer: o.id, note }))} />{x.note}</Card>
  );
}
function Request({ r, d, reload }: { r: Req; d: Concierge; reload: () => Promise<void> }) {
  const nav = useNav();
  const [code, setCode] = useState('');
  const [rating, setRating] = useState('5');
  const [text, setText] = useState('');
  const [rev, setRev] = useState(false);
  const x = useRun(reload);
  const act = (b: Record<string, unknown>) => x.run(() => acct.conciergeAct({ request: r.id, ...b }));
  return (
    <Card>
      <H2>{r.offer}</H2>
      <Hint>{`${r.business} · ${at(r.created_at)}`}</Hint>
      <Status s={r.status} />
      {r.status === 'requested' ? <>
        <P>Waiting for the business to answer with a price.</P>
        {r.promo_code ? <Note kind="ok">{`Code ${r.promo_code} is on this request.`}</Note> : <><Field label="Promo code" value={code} onChangeText={setCode} autoCapitalize="characters" maxLength={20} /><Button title="Add code" kind="quiet" busy={x.busy} onPress={() => act({ action: 'promo', code })} /></>}</> : null}
      {r.status === 'quoted' ? <>
        <Kv rows={[
          ...(r.price && (Number(r.discount) > 0 || r.tax_label) ? [['Price', `${Number(r.price).toFixed(2)} ${r.token}${Number(r.discount) > 0 ? `\nDiscount ${r.promo_code ?? ''}: -${Number(r.discount).toFixed(2)}` : ''}${r.tax_label ? `\n${r.tax_label} ${Number(r.tax_rate)}%${r.tax_included ? ' (included)' : ''}: ${Number(r.tax_amount).toFixed(2)}` : ''}`] as [string, string]] : []),
          ['Send exactly', `${Number(r.pay_amount).toFixed(6)} ${r.token}\nThe exact amount is how we match your payment. Do not round it.`], ['Network', `${r.network}\nOnly ${r.token} on ${r.network}. Another network does not arrive.`],
          ['To this address', r.address ?? ''], ['Before', at(r.expires_at)], ...(r.confirmations !== null ? [['Seen on the network', `${r.confirmations} confirmations so far`] as [string, string]] : [])]} />
        <View style={{ flexDirection: 'row', gap: space.s, flexWrap: 'wrap' }}>{r.address ? <CopyButton text={r.address} title="Copy address" /> : null}<CopyButton text={Number(r.pay_amount).toFixed(6)} title="Copy amount" /></View>
        {d.mode === 'fake' ? <><Hint>Test chain: no real money moves.</Hint><Button title="Send a test payment" kind="quiet" busy={x.busy} onPress={() => act({ action: 'fake_pay' })} /></> : null}</> : null}
      {r.status === 'paid' ? <>
        <Note kind="ok">Paid. The business has your order.</Note>
        {r.invoice_id ? <Button title="Open the invoice" kind="quiet" onPress={() => nav.push('AccountInvoicesItem', { id: r.invoice_id })} /> : null}
        {d.reviews_on ? (r.reviewed ? <Hint>Thank you for your review.</Hint> : <>
          <Button title="Write a review" kind="quiet" onPress={() => setRev(!rev)} />
          {rev ? <><P>Stars</P><Choice value={rating} options={['5', '4', '3', '2', '1'].map((s) => [s, s] as [string, string])} onChange={setRating} />
            <Field label="How did it go? In your own words." value={text} onChangeText={setText} multiline maxLength={2000} style={{ minHeight: 90, textAlignVertical: 'top' }} />
            <Button title="Send review" busy={x.busy} onPress={() => act({ action: 'review', rating: Number(rating), body: text })} /></> : null}</>) : null}</> : null}
      {(r.status === 'requested' || r.status === 'quoted') && r.confirmations === null ? <Button title="Cancel request" kind="quiet" busy={x.busy} onPress={() => act({ action: 'cancel' })} /> : null}
      {x.note}
    </Card>
  );
}
