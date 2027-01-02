import Link from 'next/link';
import { Do } from '@/features/portal/ui';
import { torontoToday } from '@/features/growth/holidays';
import { money } from '@/features/growth/fields';
import { ACCOUNTS, type Waits } from './words';

/** The fields every payment typed by hand has: the day, the account, the reference and why. */
export function PayFields({ today, why = true, account = '1010' }: { today: string; why?: boolean; account?: string }) {
  return (<><label className="fl"><span>Arrived on</span><input className="input" name="paid_on" type="date" max={today} defaultValue={today} required /></label>
    <label className="fl"><span>Arrived in</span><select className="input" name="paid_from" defaultValue={account}>{ACCOUNTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
    <label className="fl"><span>Reference of the payment</span><input className="input" name="ref" required minLength={2} maxLength={120} /></label>
    {why && <label className="fl"><span>Why it is recorded by hand</span><input className="input" name="reason" required minLength={5} maxLength={300} /></label>}</>);
}
/** Money that is recorded and waits for a second Admin, with the way to the decision. */
export function PayWaits({ w, currency }: { w: Waits; currency: string }) {
  return <p className="hint">A payment of {money(w.cents, currency)} waits for a second Admin. <Link href={`/admin/cards?view=approvals&on=${w.approval}`}>Open Approvals</Link></p>;
}
/** "Record a payment" on the row of one order or licence invoice: money that came another way. No money is sent. */
export function TakePayment({ target, due, currency, path, waits }: { target: string; due: number; currency: string; path: string; waits: Waits | null }) {
  const left = due - (waits?.cents ?? 0);
  return (<>{waits && <PayWaits w={waits} currency={currency} />}{left > 0 && <Do tier="admin" name="payment_take" path={path} set={{ target }} submit={waits ? 'Record another payment' : 'Record a payment'} confirm={`${money(left, currency)} is still due${waits ? ' besides what waits' : ''}. Record what arrived another way: this sends no money. To split one payment over several, use Payments under Bills and rates.`}>
    <label className="fl"><span>Amount in {currency}</span><input className="input" name="amount" inputMode="decimal" defaultValue={(left / 100).toFixed(2)} required /></label><PayFields today={torontoToday()} /></Do>}</>);
}
