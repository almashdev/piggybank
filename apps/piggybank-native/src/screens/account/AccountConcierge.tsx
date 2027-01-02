import { stop } from '@almash/kit/time';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { DateField, PickField } from '../../ui/pickers';
import { space, type as size, useTheme } from '../../ui/theme';
import { Badge, Button, Card, Empty, Field, H2, Note, P, Reveal } from '../../ui/ui';
import { acct } from '../../account-api';
import { useNav } from '../../nav';
import { REQUEST_WORD } from '../../words';
import { CATS, STABLE, all, askDetails, at, label, needsPin, networkName, pinOk, pointsFor, pointsValue, pts, today, usd, type Concierge, type Home, type Offer, type Req, type Rewards } from '../../account';
import { Choice, CopyLine, Hint, Kv, Page, PinField, Section, useRun } from './parts';
import { Acts, useReadOnly } from '../../ui/readonly';

// Concierge: offers from partner businesses, a request with its kind, dates and budget, the quotes (paid from the balance, with
// points, or in crypto: send exactly this amount to this address), promo codes, the invoice once paid, and a review. The amount is the match key, so it is shown whole.
export function AccountConcierge() {
  return <Page title="Concierge" load={() => all(acct.concierge(), acct.rewards(), acct.home())}>{([d, points, home], reload) => <Body d={d} purse={{ points, home }} reload={reload} />}</Page>;
}
type Purse = { points: Rewards; home: Home };
function Body({ d, purse, reload }: { d: Concierge; purse: Purse; reload: () => Promise<void> }) {
  return (
    <>
      <Hint>Partner businesses book it for you. Ask, get a price, then pay from your balance, with points or in crypto.</Hint>
      {!d.on ? <Empty title="No offers right now" body="Offers from partner businesses are listed here when there are any." /> : null}
      {d.mine.length ? <Section title="Your requests">{d.mine.map((r, i) => <Reveal key={r.id} i={i}><Request r={r} d={d} purse={purse} reload={reload} /></Reveal>)}</Section> : null}
      {d.on ? <Section title="Offers">{d.offers.length === 0 ? <Empty title="No offers right now" /> : d.offers.map((o) => <OfferCard key={o.id} o={o} reload={reload} />)}</Section> : null}
    </>
  );
}
function OfferCard({ o, reload }: { o: Offer; reload: () => Promise<void> }) {
  const ro = useReadOnly();
  const [open, setOpen] = useState(false);
  const none = { category: '', budget: '', from: '', to: '', note: '' };
  const [v, setV] = useState(none);
  const x = useRun(async () => { setV(none); setOpen(false); await reload(); });
  const set = (k: keyof typeof none) => (t: string) => setV({ ...v, [k]: t });
  const send = () => x.run(() => acct.act('concierge_request', { offer: o.id, ...Object.fromEntries(Object.entries(v).filter(([, t]) => t.trim()).map(([k, t]) => [k, t.trim()])) }), 'Request sent. The business will answer with a price.');
  return (
    <Card><H2>{o.title}</H2><Hint>{o.business}</Hint><P>{o.summary}</P>
      {ro ? null : !open ? <Button title="Ask for this offer" onPress={() => { x.setMsg(null); setOpen(true); }} /> : <>
        <PickField label="Kind of service" value={v.category} options={[['', 'Not sure'], ...CATS]} onChange={set('category')} />
        <DateField label="From (optional)" value={v.from} min={today()} onChange={set('from')} />
        <DateField label="To (optional)" value={v.to} min={v.from || today()} onChange={set('to')} />
        <Field label="Budget in dollars (optional)" value={v.budget} onChangeText={set('budget')} keyboardType="decimal-pad" placeholder="500" maxLength={10} />
        <Field label="What the business should know (optional)" value={v.note} onChangeText={set('note')} multiline maxLength={2000} placeholder="Two people, near the station" style={{ minHeight: 80, textAlignVertical: 'top' }} />
        <Button title="Send my request" busy={x.busy} onPress={send} /><Button title="Not now" kind="quiet" onPress={() => setOpen(false)} /></>}
      {x.note}</Card>
  );
}
/** Pay a quote from the card balance, with points for part or all of it. The server says what leaves before anything is paid. */
function Pay({ r, purse: { points: p, home }, reload }: { r: Req; purse: Purse; reload: () => Promise<void> }) {
  const total = Math.round(Number(r.amount) * 100), worth = p.point_cents * p.concierge_x, need = pointsFor(total, worth), have = p.hold ? 0 : p.available;
  const can = have >= p.min && need >= p.min, most = Math.min(have, need);
  const [use, setUse] = useState('0');
  const [ask, setAsk] = useState('');
  const [pin, setPin] = useState('');
  const x = useRun(reload);
  const look = () => x.run(async () => { const a = await acct.act('concierge_pay', { id: r.id, points: Number(use), preview: true }); if (a.ok) { setAsk(a.data.say); return { ok: true, data: { say: '' } }; } return a; }, '');
  return (
    <View style={{ gap: space.m }}>
      <P quiet>Pay with</P>
      <Choice value={use} options={[['0', `Card balance (${usd(home.balance_cents)})`], ...(can ? [[String(most), `${pts(most)} points, worth ${usd(Math.min(pointsValue(most, worth), total))}`] as [string, string]] : [])]} onChange={(u) => { setUse(u); setAsk(''); x.setMsg(null); }} />
      <Hint>{can ? `A point is worth ${p.concierge_x} times more on concierge orders.` : `Points work here from ${pts(p.min)} points, on orders worth at least that many.`}</Hint>
      {!ask ? <Button title={`Pay ${usd(total)}`} busy={x.busy} onPress={look} /> : <>
        <P>{ask}</P>
        {needsPin(total) ? <PinField value={pin} onChange={setPin} /> : null}
        <Button title="Yes, pay now" busy={x.busy} disabled={needsPin(total) && !pinOk(pin)} onPress={() => x.run(() => acct.act('concierge_pay', { id: r.id, points: Number(use), ...(needsPin(total) ? { pin } : {}) }).finally(() => setPin('')))} />
        <Button title="Back" kind="quiet" onPress={() => setAsk('')} /></>}
      {x.note}
    </View>
  );
}
function Request({ r, d, purse, reload }: { r: Req; d: Concierge; purse: Purse; reload: () => Promise<void> }) {
  const ro = useReadOnly();
  const nav = useNav();
  const { c } = useTheme();
  const stable = STABLE.includes(r.token ?? ''), more = askDetails(r);
  const [crypto, setCrypto] = useState(!stable);
  const [again, setAgain] = useState<{ from: string; to: string } | null>(null);
  const [code, setCode] = useState('');
  const [rating, setRating] = useState('5');
  const [text, setText] = useState('');
  const [rev, setRev] = useState(false);
  const [reply, setReply] = useState('');
  const open = r.status === 'requested' ? r.asks?.find((a) => !a.answer) : undefined;
  const x = useRun(reload);
  const act = (b: Record<string, unknown>) => x.run(() => acct.conciergeAct({ request: r.id, ...b }));
  return (
    <Card>
      <H2>{r.offer}</H2>
      <Hint>{`${r.business} · ${at(r.created_at)}`}</Hint>
      <Badge kind={r.status === 'paid' ? 'ok' : r.status === 'quoted' ? 'warn' : 'quiet'}>{r.status === 'quoted' && r.part_cents ? 'Part paid' : REQUEST_WORD[r.status] ?? label(r.status)}</Badge>
      {more ? <P>{more}</P> : null}{r.note ? <P quiet>{r.note}</P> : null}
      {r.asks?.filter((a) => a.answer).map((a) => <P key={a.id} quiet>{`${a.question}\nYou: ${a.answer}`}</P>)}
      {r.status === 'declined' && r.decline_reason ? <P>{`The business wrote: ${r.decline_reason}`}</P> : null}
      {r.status === 'requested' ? <>
        {open ? <><P>{`${r.business} asks: ${open.question}`}</P>{ro ? null : <><Field label="Your answer" value={reply} onChangeText={setReply} multiline maxLength={1000} style={{ minHeight: 80, textAlignVertical: 'top' }} /><Hint>Never send a card number, a PIN or an identity document.</Hint>
          <Button title="Send answer" busy={x.busy} onPress={async () => { if (!reply.trim()) return x.setMsg({ kind: 'bad', text: 'Check: Your answer.' }); if (await x.run(() => acct.act('concierge_answer', { id: r.id, text: reply.trim() }), 'Answer sent. The business comes back with a price.')) setReply(''); }} /></>}</> : <P>Waiting for the business to answer with a price.</P>}
        {r.promo_code ? <Note kind="ok">{`Code ${r.promo_code} is on this request.`}</Note> : <><Field label="Promo code" value={code} onChangeText={setCode} autoCapitalize="characters" maxLength={20} /><Button title="Add code" kind="quiet" busy={x.busy} onPress={() => act({ action: 'promo', code })} /></>}</> : null}
      {r.status === 'quoted' && r.paid_from === 'hand' ? <><Note kind="ok">{r.part_cents ? `We recorded ${((r.part_cents ?? 0) / 100).toFixed(2)} ${r.token} of ${Number(r.amount).toFixed(2)} ${r.token}.` : 'The payment recorded for this order was taken back.'}</Note>
        <P>{`${(Number(r.amount) - (r.part_cents ?? 0) / 100).toFixed(2)} ${r.token} is still due. Our team agrees with you how to pay the rest.`}</P><Button title="Write to us" kind="quiet" onPress={() => nav.push('AccountSupport')} /></> : null}
      {r.status === 'quoted' && r.paid_from !== 'hand' ? <>
        <Text style={{ color: c.text, fontSize: size.display, fontWeight: '800' }}>{`${Number(r.amount).toFixed(2)} ${r.token}`}</Text>
        <Hint>{`This price is held until ${stop(at(r.expires_at))}`}</Hint>
        {r.confirmations !== null ? <Note kind="ok">{`We see your transfer: ${r.confirmations} confirmations so far.`}</Note> : stable ? <Acts><Pay r={r} purse={purse} reload={reload} /></Acts> : null}
        {!ro && stable && !crypto ? <Button title="Pay in crypto instead" kind="quiet" onPress={() => setCrypto(true)} /> : null}
        {crypto ? <><Kv rows={[
          ...(r.price && (Number(r.discount) > 0 || r.tax_label) ? [['Price', `${Number(r.price).toFixed(2)} ${r.token}${Number(r.discount) > 0 ? `\nDiscount ${r.promo_code ?? ''}: -${Number(r.discount).toFixed(2)}` : ''}${r.tax_label ? `\n${r.tax_label} ${Number(r.tax_rate)}%${r.tax_included ? ' (included)' : ''}: ${Number(r.tax_amount).toFixed(2)}` : ''}`] as [string, string]] : []),
          ['Send exactly', `${Number(r.pay_amount).toFixed(6)} ${r.token}\nThe exact amount is how we match your payment. Do not round it.`], ['Network', `${networkName(r.network)}\nOnly ${r.token} on ${networkName(r.network)}. Another network does not arrive.`],
        ]} />
        {r.address ? <CopyLine name="Address" text={r.address} /> : null}<CopyLine name="Exact amount" text={Number(r.pay_amount).toFixed(6)} />
        {d.mode === 'fake' ? <><Hint>Test chain: no real money moves.</Hint><Button title="Send a test payment" kind="quiet" busy={x.busy} onPress={() => act({ action: 'fake_pay' })} /></> : null}</> : null}</> : null}
      {r.status === 'paid' ? <>
        <Note kind="ok">{`Paid. The business has your order.${r.paid_from && !['crypto', 'hand'].includes(r.paid_from) ? ` ${[r.paid_cents ? `${usd(r.paid_cents)} from your balance` : '', r.paid_points ? `${pts(r.paid_points)} points` : ''].filter(Boolean).join(' and ')}.` : ''}`}</Note>
        {r.invoice_id ? <Button title="Open the invoice" kind="quiet" onPress={() => nav.push('AccountInvoicesItem', { id: r.invoice_id })} /> : null}
        {d.reviews_on ? (r.reviewed ? <Hint>Thank you for your review.</Hint> : <Acts>
          <Button title="Write a review" kind="quiet" onPress={() => setRev(!rev)} />
          {rev ? <><P>Stars</P><Choice value={rating} options={['5', '4', '3', '2', '1'].map((s) => [s, s] as [string, string])} onChange={setRating} />
            <Field label="How did it go? In your own words." value={text} onChangeText={setText} multiline maxLength={2000} style={{ minHeight: 90, textAlignVertical: 'top' }} />
            <Button title="Send review" busy={x.busy} onPress={() => act({ action: 'review', rating: Number(rating), body: text })} /></> : null}</Acts>) : null}</> : null}
      {['paid', 'expired', 'cancelled', 'declined'].includes(r.status) && d.offers.some((o) => o.id === r.offer_id) ? (ro ? null : !again ? <Button title="Order it again" kind="quiet" onPress={() => setAgain({ from: '', to: '' })} /> : <>
        <DateField label="From (optional)" value={again.from} min={today()} onChange={(from) => setAgain({ ...again, from })} /><DateField label="To (optional)" value={again.to} min={again.from || today()} onChange={(to) => setAgain({ ...again, to })} />
        <Hint>Your note and budget are sent again.</Hint>
        <Button title="Ask for a new price" busy={x.busy} onPress={() => x.run(() => acct.act('concierge_request', { again: r.id, ...(again.from ? { from: again.from } : {}), ...(again.to ? { to: again.to } : {}) }).finally(() => setAgain(null)), 'Request sent. The business will answer with a price.')} /></>) : null}
      {(r.status === 'requested' || (r.status === 'quoted' && r.paid_from !== 'hand')) && r.confirmations === null ? <Button title="Cancel request" kind="quiet" busy={x.busy} confirm={{ title: 'Cancel this request?', yes: 'Cancel the request' }} onPress={() => act({ action: 'cancel' })} /> : null}
      {x.note}
    </Card>
  );
}
