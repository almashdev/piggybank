import { Do } from '@/features/portal/ui';
import { F, day, longDay, money } from '@/features/growth/fields';
import { torontoToday } from '@/features/growth/holidays';
import { getSession, read } from '@/lib/server/session';
import { askedFirst } from './words';

// Bills that come every month or every year (0148): approved once, then each one is in the books on its day by itself until it is stopped.
interface Plan { id: string; supplier: string; every: 'month' | 'year'; next_on: string | null; last_on: string | null; currency: string; total_cents: number; tax_cents: number; tax_claim: boolean; account: string; note: string | null; status: string; made: number; by: string | null; decider: string | null; stopper: string | null; decision_note: string | null; mine: boolean }
interface Plans { currency: string; accounts: Array<{ code: string; name: string }> | null; rows: Plan[] }
const PATH = '/admin/books?view=repeating', STATE: Record<string, string> = { waiting: 'queued', approved: 'ok' };
export async function Repeating({ on }: { on?: string }) {
  const [d, me] = await Promise.all([read<Plans>('admin', 'bill_plans', {}), getSession()]), owner = me?.role === 'super_admin';
  return (<>
    <section className="panel"><h2>Add a bill that repeats</h2><p className="hint">Software, a server, staff. A second Admin approves it once. Then each bill is in the books on its day by itself, and a to do asks you to pay it and to add the receipt. A new price is a new entry: stop the old one first.</p>
      <Do key={d.rows.length} tier="admin" name="bill_plan_save" path={PATH} submit="Save the repeating bill" done="Saved. It starts once it is approved." inline={false}><div className="gf">
        <F id="r-s" label="Supplier"><input className="input" name="supplier" required minLength={2} maxLength={120} /></F><F id="r-e" label="It comes"><select className="input" name="every" defaultValue="month"><option value="month">Every month</option><option value="year">Every year</option></select></F>
        <F id="r-d" label="Day of the next bill"><input className="input" name="start_on" type="date" min={torontoToday()} required /></F>
        <F id="r-t" label="Total, tax included"><input className="input" name="total" inputMode="decimal" placeholder="113.00" required /></F><F id="r-x" label="GST/HST in it"><input className="input" name="tax" inputMode="decimal" placeholder="13.00" /></F><F id="r-c" label="Currency"><input className="input" name="currency" defaultValue={d.currency} pattern="[A-Za-z]{3}" maxLength={3} required /></F>
        <F id="r-a" label="What it is for"><select className="input" name="account" required defaultValue=""><option value="">Choose</option>{(d.accounts ?? []).map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}</select></F>
        <F id="r-m" label="Note (optional)" wide><input className="input" name="note" maxLength={500} /></F>
        <F id="r-y" label="GST/HST"><select className="input" name="b:tax_claim" defaultValue="true"><option value="true">Claim it back</option><option value="false">Do not claim it</option></select></F></div></Do></section>
    {!d.rows.length && <p className="empty">No bill repeats yet. Add the first one above.</p>}
    {askedFirst(d.rows, on).map((x) => <section className="panel" key={x.id}><h2>{x.supplier}: {money(x.total_cents, x.currency)} every {x.every} <span className={`badge badge--${STATE[x.status] ?? 'off'}`}>{x.status === 'approved' ? 'repeats' : x.status}</span></h2>
      <ul className="facts-line">{x.next_on && <li>Next on <b>{longDay(day(x.next_on))}</b></li>}{x.last_on && <li>Last on {longDay(day(x.last_on))}</li>}<li>{x.made} {x.made === 1 ? 'bill' : 'bills'} so far</li><li>{x.account}</li><li>GST/HST <b>{money(x.tax_cents, x.currency)}</b>{x.tax_cents > 0 && !x.tax_claim ? ', not claimed' : ''}</li><li>Added by {x.by ?? 'a former member'}</li>{x.decider && <li>Decided by {x.decider}</li>}{x.stopper && <li>Stopped by {x.stopper}</li>}</ul>
      {x.note && <p>{x.note}</p>}{x.decision_note && <p className="hint">Note: {x.decision_note}</p>}
      <div className="row">{x.status === 'waiting' && <>{x.mine && !owner ? <p className="hint">Another Admin approves a bill you entered.</p> : <Do tier="admin" name="bill_plan_decide" path={PATH} set={{ id: x.id, to: 'approved' }} submit="Approve" done="Approved." />}
        <Do tier="admin" name="bill_plan_decide" path={PATH} set={{ id: x.id, to: 'declined' }} submit="Decline" done="Declined."><input className="input" name="note" aria-label="Why" placeholder="Why" required minLength={3} maxLength={300} /></Do></>}
        {x.status === 'approved' && <Do tier="admin" name="bill_plan_stop" path={PATH} set={{ id: x.id }} submit="Stop" done="Stopped. No more bills come." confirm="No more bills come. The ones in the books stay." />}</div></section>)}
  </>);
}
