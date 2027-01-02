import { stop } from '@almash/kit/time';
import Link from 'next/link';
import { Do, when } from '@/features/portal/ui';
import { day, longDay, money } from '@/features/growth/fields';
import { read } from '@/lib/server/session';
import { PayParts } from './PayParts';
import { PayFields } from './TakePayment';
import { ACCOUNTS, accountName, secondAdminRule, type Target } from './words';

// Every payment that was recorded, with its correction (0149), and the form for one that came another way (0153). A wrong one is never changed: an entry takes it back and a new one stands beside it.
interface Pay { id: string; kind: 'bill' | 'invoice' | 'licence' | 'order' | 'commission' | 'payout'; what: string; cents: number; currency: string; account: string; paid_on: string; ref: string | null; on_chain: boolean; target: string; reason: string | null; part: boolean; at: string; by: string | null; booked: boolean; replaces: boolean; waiting: boolean; fixed: { reason: string; at: string; by: string | null; approver: string | null; again: boolean } | null }
interface Data { today: string; limit_usd: number; targets: Target[]; open: Open[]; rows: Pay[] }
interface Open { approval: string; parts: string[]; say: string; ref: string; paid_on: string; account: string; reason: string | null; why: string; by: string | null; at: string }
const PATH = '/admin/books?view=payments', KIND = { bill: 'Bill', invoice: 'Invoice', licence: 'Licence invoice', order: 'Order', commission: 'Commission', payout: 'Partner payout' };
const received = (x: Pay) => x.kind === 'invoice' || x.kind === 'licence' || x.kind === 'order';
export async function Payments() {
  const d = await read<Data>('admin', 'hand_payments', {});
  const own = (x: Pay): Target[] => [...(d.targets.some((t) => t.target === x.target) ? [] : [{ target: x.target, name: x.what, currency: x.currency, due_cents: 0 }]), ...d.targets.filter((t) => t.currency === x.currency)];
  return (<>
    <section className="panel"><h2>Record a payment</h2><p className="hint">For money that came another way: a bank transfer for an order, a licence or an invoice. It sends no money. The same reference is counted once.</p>
      {d.targets.length ? <Do key={d.rows.length} tier="admin" name="payment_take" path={PATH} submit="Record the payment" inline={false}><div className="gf"><PayParts targets={d.targets} /><PayFields today={d.today} /></div></Do> : <p className="empty">{d.open.length ? 'Nothing else is waiting for a payment.' : 'Nothing waits for a payment: no open invoice and no open order.'}</p>}</section>
    {d.open.map((o) => <section className="panel" key={o.approval}><h2>Received {o.say}: {o.parts.join('; ')} <span className="badge badge--queued">waits for a second Admin</span></h2>
      <ul className="facts-line"><li>{longDay(day(o.paid_on))}</li><li>{accountName(o.account)}</li><li>Reference <b className="mono">{o.ref}</b></li><li>Recorded by {o.by ?? 'a former member'}, {when(o.at)}</li></ul>
      <p className="hint">It counts once a second Admin approves it: {o.why}. <Link href={`/admin/cards?view=approvals&on=${o.approval}`}>Open Approvals</Link></p></section>)}
    <p>A payment typed by mistake is never changed or removed. The correction takes it back in the books, puts the right one beside it, and keeps your reason. {secondAdminRule(d.limit_usd)}</p>
    {!d.rows.length && <p className="empty">No payment recorded yet.</p>}
    {d.rows.map((x) => <section className="panel" key={x.id}><h2>{received(x) ? 'Received' : 'Paid'} {money(x.cents, x.currency)}: {x.what} <span className={`badge badge--${x.fixed ? 'off' : x.waiting ? 'queued' : 'ok'}`}>{x.fixed ? 'taken back' : x.waiting ? 'correction waits' : KIND[x.kind]}</span></h2>
      <ul className="facts-line"><li>{longDay(day(x.paid_on))}</li><li>{accountName(x.account)}</li>{x.ref && <li>Reference <b className="mono">{x.ref}</b></li>}<li>{x.on_chain ? 'Matched on the network by itself' : `Recorded by ${x.by ?? 'a former member'}`}</li>{x.part && <li>Part of one payment</li>}{x.replaces && <li>Corrects an earlier one</li>}{!x.fixed && <li>{x.booked ? 'In the books' : 'Goes into the books within a minute, once its rate is known'}</li>}</ul>
      {!x.fixed && x.reason && <p className="hint">{stop(x.reason)}</p>}
      {x.fixed && <p className="hint">{x.fixed.again ? 'Corrected' : 'Taken back'} by {x.fixed.by ?? 'a former member'}{x.fixed.approver ? `, approved by ${x.fixed.approver}` : ''}, {when(x.fixed.at)}: {stop(x.fixed.reason)}</p>}
      {x.waiting && <p className="hint">A correction of it waits for a second Admin. <Link href="/admin/cards?view=approvals">Open Approvals</Link></p>}
      {!x.fixed && !x.waiting && !x.on_chain && x.booked && <div className="row">
        <Do tier="admin" name="payment_fix" path={PATH} set={{ id: x.id, what: 'change' }} submit={received(x) ? 'Correct, move or split it' : 'Correct it'} done="Corrected." quiet confirm={received(x) ? 'Write what is right. To move it, choose what it is for. To split it, add a part. The old entry is taken back and this one takes its place.' : 'Write what is right. The old entry is taken back and this one takes its place.'}>
          {received(x) && <PayParts targets={own(x)} amount={(x.cents / 100).toFixed(2)} first={x.target} />}
          <label className="fl"><span>Day of the payment</span><input className="input" name="paid_on" type="date" max={d.today} defaultValue={day(x.paid_on)} required /></label>
          <label className="fl"><span>Account</span><select className="input" name="paid_from" defaultValue={x.account}>{ACCOUNTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="fl"><span>{x.kind === 'bill' ? 'Reference (optional)' : 'Reference'}</span><input className="input" name="ref" defaultValue={x.ref ?? ''} required={x.kind !== 'bill'} minLength={2} maxLength={120} /></label>
          <label className="fl"><span>Why</span><input className="input" name="reason" required minLength={5} maxLength={300} /></label></Do>
        <Do tier="admin" name="payment_fix" path={PATH} set={{ id: x.id, what: 'undo' }} submit="Take it back" done="Taken back." quiet confirm="For a payment that never happened. What it paid is open again."><label className="fl"><span>Why</span><input className="input" name="reason" required minLength={5} maxLength={300} /></label></Do></div>}</section>)}
  </>);
}
