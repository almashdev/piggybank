import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/client';
import { getHolder, hGet } from '@/server/account';
import { cardAct } from '@/server/actions/card';
import { CardNav, Footer, Money, type TxJson } from '@/features/card/ui';
import { at, day, future, label } from '@/features/card/format';

export const metadata = { title: 'Payment' };
const REASONS: Array<[string, string]> = [['not_me', 'I did not make this payment'], ['not_received', 'I did not get what I paid for'], ['not_as_described', 'It was not as described'], ['double_charge', 'I was charged twice'], ['wrong_amount', 'The amount is wrong'], ['cancelled_subscription', 'I cancelled, but was still charged']];
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  const { id } = await params;
  const t = await hGet<TxJson | null>(h, 'tx', { tx: id }).catch(() => null);
  if (!t) return (<><h1>Payment</h1><p className="alert">That payment was not found. <Link href="/account/transactions">All payments</Link></p></>);
  const ro = h.view_as, canDispute = t.kind === 'purchase' && t.status === 'settled' && !t.dispute && future(t.dispute_until);
  return (<>
    <p className="kicker">Payment</p><h1>{t.merchant}</h1>
    <CardNav here="/account/transactions" />
    <p><Money cents={t.amount_cents} big sign /></p>
    <dl className="kv"><dt>When</dt><dd>{at(t.at)}</dd>{t.settled_at && <><dt>Settled</dt><dd>{at(t.settled_at)}</dd></>}<dt>Status</dt><dd>{label(t.status)}</dd>
      <dt>Card</dt><dd>{t.card ?? ''}</dd><dt>Category</dt><dd>{t.category}{t.mcc ? ` (MCC ${t.mcc})` : ''}</dd>{t.refunded_cents > 0 && <><dt>Refunded</dt><dd><Money cents={t.refunded_cents} /></dd></>}<dt>Points</dt><dd>{t.points}</dd></dl>
    {t.decline && <div className="card"><h2>Why it was declined</h2><p>{t.decline.reason}</p><p><strong>Fix:</strong> {t.decline.fix}</p>
      <p className="row">{t.decline.action === 'topup' && <Link className="btn btn--primary btn--sm" href="/account/topup">Top up</Link>}{['blocks', 'limits', 'unfreeze'].includes(t.decline.action) && <Link className="btn btn--sm" href="/account/cards">Open cards</Link>}{t.decline.action === 'status' && <Link className="btn btn--sm" href="/status">Service status</Link>}</p></div>}
    {t.dispute && <p className="ok-note">Dispute: {label(t.dispute.status)}. <Link href="/account/cases">Follow it</Link></p>}
    {!ro && t.merchant_id && <ActionForm action={cardAct} submit="Block this merchant" className="inline" small><input type="hidden" name="_op" value="merchant_block" /><input type="hidden" name="_path" value="/account/transactions" /><input type="hidden" name="tx" value={t.id} /></ActionForm>}
    {!ro && t.status === 'pending' && <ActionForm action={cardAct} submit="Not me: freeze the card" className="inline" small><input type="hidden" name="_op" value="not_me" /><input type="hidden" name="_path" value="/account/cards" /><input type="hidden" name="tx" value={t.id} /></ActionForm>}
    {!ro && canDispute && <section className="card" style={{ marginTop: 24 }}><h2>Dispute this payment</h2>
      <p className="muted">Disputes are free, always. The money comes back only if the dispute is won; there is no credit while it is open. You have until {day(t.dispute_until)}.</p>
      <ActionForm action={cardAct} submit="Send the dispute"><input type="hidden" name="_op" value="dispute_open" /><input type="hidden" name="_path" value="/account/cases" /><input type="hidden" name="tx" value={t.id} />
        <div className="field"><label className="label" htmlFor="reason">What happened</label><select className="input" id="reason" name="reason" required>{REASONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        <div className="field"><label className="label" htmlFor="details">Details (dates, order number, what the merchant said)</label><textarea className="input" id="details" name="details" maxLength={4000} /></div>
        <p className="hint">&quot;I did not make this payment&quot; also freezes the card at once. You can get a new card in Cards.</p></ActionForm></section>}
    {!ro && <ActionForm action={cardAct} submit="Ask support about this payment" className="inline" small><input type="hidden" name="_op" value="support_open" /><input type="hidden" name="_path" value="/account/cases" /><input type="hidden" name="tx" value={t.id} /><input type="hidden" name="body" value="Please help with this payment." /></ActionForm>}
    <p><Link href="/account/transactions">All payments</Link></p>
    <Footer />
  </>);
}
