import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/client';
import { getHolder, hGet } from '@/server/account';
import { cardAct } from '@/server/actions/card';
import { Ask, Footer, Money, Op, PinField, Section, type TxJson } from '@/features/card/ui';
import { at, day, future, label, recent } from '@/features/card/format';

export const metadata = { title: 'Payment' };
const REASONS: Array<[string, string]> = [['not_me', 'I did not make this payment'], ['not_received', 'I did not get what I paid for'], ['not_as_described', 'It was not as described'], ['double_charge', 'I was charged twice'], ['wrong_amount', 'The amount is wrong'], ['cancelled_subscription', 'I cancelled, but was still charged']];
const OWN_RULE = ['mcc_blocked_user', 'merchant_blocked', 'limit_exceeded', 'channel_disabled'];
// where each kind of decline is fixed: the action in pb.decline_reason
const FIX: Record<string, [string, string]> = { topup: ['Top up', '/account/topup'], unfreeze: ['Open the card', '/account/cards'], limits: ['Change the limit', '/account/cards'], blocks: ['Open the card settings', '/account/cards'], details: ['Show card details', '/account/cards'],
  threeds: ['See checks to approve', '/account'], support: ['Message support', '/account/cases'], case: ['Open your case', '/account/cases'], pause: ['End the pause', '/account/cards'], status: ['Service status', '/status'] };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  const { id } = await params;
  const t = await hGet<TxJson | null>(h, 'tx', { tx: id }).catch(() => null);
  if (!t) return (<><h1>Payment</h1><p className="alert">That payment was not found. <Link href="/account/transactions">All payments</Link></p></>);
  const ro = h.view_as, path = `/account/transactions/${t.id}`, canDispute = t.kind === 'purchase' && t.status === 'settled' && !t.dispute && future(t.dispute_until);
  const once = !!t.decline_code && OWN_RULE.includes(t.decline_code) && recent(t.at, 24), fix = t.decline ? FIX[t.decline.action] : undefined;
  const fixTo = fix && ['unfreeze', 'limits', 'blocks'].includes(t.decline!.action) && t.card_id ? `${fix[1]}#${t.card_id}` : t.decline?.action === 'details' && t.card_id ? `/account/cards/${t.card_id}/reveal` : fix?.[1];
  return (<>
    <p><Link href="/account/transactions">All payments</Link></p>
    <h1>{t.merchant}</h1>
    <p><Money cents={t.amount_cents} big sign /></p>
    <dl className="kv"><dt>When</dt><dd>{at(t.at)}</dd>{t.settled_at && <><dt>Settled</dt><dd>{at(t.settled_at)}</dd></>}<dt>Status</dt><dd>{t.status === 'settled' ? 'Paid' : t.status === 'reversed' ? 'Cancelled' : label(t.status)}</dd>
      {t.card && <><dt>Card</dt><dd>{t.card}</dd></>}<dt>Kind of shop</dt><dd>{t.category}</dd>{t.refunded_cents > 0 && <><dt>Refunded</dt><dd><Money cents={t.refunded_cents} /></dd></>}{t.points > 0 && <><dt>Points</dt><dd>{t.points}</dd></>}</dl>
    {t.decline && <section className="panel stage"><h2>Why it was declined</h2><p>{t.decline.reason}</p><p>{t.decline.fix}</p>
      {!ro && t.decline.action === 'fraud' && <ActionForm action={cardAct} submit="It was me" className="inline"><Op op="fraud_ok" path={path} set={{ tx: t.id }} /></ActionForm>}
      {!ro && once && <Ask label="Allow it once" primary><p>One payment at {t.merchant}, up to <Money cents={Math.abs(t.amount_cents)} />, in the next 10 minutes. Your settings stay as they are.</p>
        <ActionForm action={cardAct} submit="Allow it once"><Op op="allow_once" path={path} set={{ tx: t.id }} /><PinField id="once-pin" /></ActionForm></Ask>}
      {fix && <p style={{ marginTop: 12 }}><Link className={`btn${once ? '' : ' btn--primary'}`} href={fixTo!}>{fix[0]}</Link></p>}</section>}
    {t.dispute && <p className="alert is-info">Dispute: {label(t.dispute.status)}. <Link href="/account/cases#disputes">Follow it</Link></p>}
    {!ro && t.status === 'pending' && <div className="panel"><h2>Not you?</h2><p>Freeze the card now. You can dispute the payment for free once it settles.</p><ActionForm action={cardAct} submit="Not me, freeze the card" className="inline"><Op op="not_me" path={path} set={{ tx: t.id }} /></ActionForm></div>}
    {!ro && <Section title="What you can do"><div className="stack">
      {t.merchant_id && t.kind === 'purchase' && <div className="between"><span>{t.merchant_blocked ? `${t.merchant} is blocked on this card.` : `Stop ${t.merchant} from charging this card.`}</span>
        <ActionForm action={cardAct} submit={t.merchant_blocked ? 'Unblock' : 'Block this shop'} className="inline" quiet><Op op="merchant_block" path={path} set={{ tx: t.id, on: !t.merchant_blocked }} /></ActionForm></div>}
      <Ask label="Ask support about this payment"><ActionForm action={cardAct} submit="Send"><Op op="support_open" path="/account/cases" set={{ tx: t.id }} />
        <div className="field"><label className="label" htmlFor="ask">Your question</label><textarea className="input" id="ask" name="body" required maxLength={4000} defaultValue="Please help with this payment." /></div></ActionForm></Ask></div></Section>}
    {!ro && canDispute && <Section title="Dispute this payment"><div className="card">
      <p className="muted">Disputes are free, always. The money comes back only if the dispute is won; there is no credit while it is open. You have until {day(t.dispute_until)}.</p>
      <ActionForm action={cardAct} submit="Send the dispute" quiet><Op op="dispute_open" path={path} set={{ tx: t.id }} />
        <div className="field"><label className="label" htmlFor="reason">What happened</label><select className="input" id="reason" name="reason" required defaultValue=""><option value="" disabled>Choose what happened</option>{REASONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        <div className="field"><label className="label" htmlFor="details">Details (dates, order number, what the shop said)</label><textarea className="input" id="details" name="details" maxLength={4000} /></div>
        <p className="hint">&quot;I did not make this payment&quot; also freezes the card at once.</p></ActionForm></div></Section>}
    <Footer />
  </>);
}
