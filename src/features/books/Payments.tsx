import { stop } from '@almash/kit/time';
import { Do, when } from '@/features/portal/ui';
import { day, longDay, money } from '@/features/growth/fields';
import { read } from '@/lib/server/session';
import { ACCOUNTS, accountName } from './words';

// Every payment that was recorded, with its correction (0148). A wrong one is never changed: an entry takes it back and a new one stands beside it.
interface Pay { id: string; kind: 'bill' | 'invoice' | 'commission' | 'payout'; what: string; cents: number; currency: string; account: string; paid_on: string; ref: string | null; on_chain: boolean; invoice_id: string | null; at: string; by: string | null; booked: boolean; replaces: boolean; waiting: boolean; fixed: { reason: string; at: string; by: string | null; approver: string | null; again: boolean } | null }
interface Data { today: string; limit_usd: number; invoices: Array<{ id: string; name: string; currency: string }>; rows: Pay[] }
const PATH = '/admin/books?view=payments', KIND = { bill: 'Bill', invoice: 'Invoice', commission: 'Commission', payout: 'Partner payout' };
export async function Payments() {
  const d = await read<Data>('admin', 'hand_payments', {});
  return (<>
    <p>A payment typed by mistake is never changed or removed. The correction takes it back in the books, puts the right one beside it, and keeps your reason. Above ${Number(d.limit_usd)} a second Admin approves it first.</p>
    {!d.rows.length && <p className="empty">No payment recorded yet.</p>}
    {d.rows.map((x) => <section className="panel" key={x.id}><h2>{x.kind === 'invoice' ? 'Received' : 'Paid'} {money(x.cents, x.currency)}: {x.what} <span className={`badge badge--${x.fixed ? 'off' : x.waiting ? 'queued' : 'ok'}`}>{x.fixed ? 'taken back' : x.waiting ? 'correction waits' : KIND[x.kind]}</span></h2>
      <ul className="facts-line"><li>{longDay(day(x.paid_on))}</li><li>{accountName(x.account)}</li>{x.ref && <li>Reference <b className="mono">{x.ref}</b></li>}<li>{x.on_chain ? 'Matched on the network by itself' : `Recorded by ${x.by ?? 'a former member'}`}</li>{x.replaces && <li>Corrects an earlier one</li>}{!x.fixed && <li>{x.booked ? 'In the books' : 'Goes into the books within a minute, once its rate is known'}</li>}</ul>
      {x.fixed && <p className="hint">{x.fixed.again ? 'Corrected' : 'Taken back'} by {x.fixed.by ?? 'a former member'}{x.fixed.approver ? `, approved by ${x.fixed.approver}` : ''}, {when(x.fixed.at)}: {stop(x.fixed.reason)}</p>}
      {!x.fixed && !x.waiting && !x.on_chain && x.booked && <div className="row">
        <Do tier="admin" name="payment_fix" path={PATH} set={{ id: x.id, what: 'change' }} submit="Correct it" done="Corrected." quiet confirm="Write what is right. The old entry is taken back and this one takes its place.">
          {x.kind === 'invoice' && <><label className="fl"><span>Amount in {x.currency}</span><input className="input" name="amount" inputMode="decimal" defaultValue={(x.cents / 100).toFixed(2)} required /></label>
            <label className="fl"><span>For the invoice</span><select className="input" name="invoice" defaultValue={x.invoice_id ?? ''}>{d.invoices.filter((i) => i.currency === x.currency).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select></label></>}
          <label className="fl"><span>Day of the payment</span><input className="input" name="paid_on" type="date" max={d.today} defaultValue={day(x.paid_on)} required /></label>
          <label className="fl"><span>Account</span><select className="input" name="paid_from" defaultValue={x.account}>{ACCOUNTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="fl"><span>{x.kind === 'bill' ? 'Reference (optional)' : 'Reference'}</span><input className="input" name="ref" defaultValue={x.ref ?? ''} required={x.kind !== 'bill'} minLength={2} maxLength={120} /></label>
          <label className="fl"><span>Why</span><input className="input" name="reason" required minLength={5} maxLength={300} /></label></Do>
        <Do tier="admin" name="payment_fix" path={PATH} set={{ id: x.id, what: 'undo' }} submit="Take it back" done="Taken back." quiet confirm="For a payment that never happened. What it paid is open again."><label className="fl"><span>Why</span><input className="input" name="reason" required minLength={5} maxLength={300} /></label></Do></div>}</section>)}
  </>);
}
