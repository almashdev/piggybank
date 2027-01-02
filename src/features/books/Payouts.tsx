import { Do } from '@/features/portal/ui';
import { day, longDay, money } from '@/features/growth/fields';
import { read } from '@/lib/server/session';
import { statementNo } from '@/features/books/paper';
import { ACCOUNTS } from './words';

// What the referral partners earned up to a day, paid in one list (0148). The system sends no money: an Admin makes each transfer and notes it here.
interface Row { id: string; no: number; partner: string; email: boolean; token: string; n: number; cents: number; paid_on: string | null; ref: string | null }
interface Data { until: string; today: string; limit_usd: number; owed: Array<{ partner: string; token: string; n: number; cents: number }>; runs: Array<{ id: string; up_to: string; created_at: string; by: string | null; approver: string | null; status: string; rows: Row[] }> }
const STATE: Record<string, [string, string]> = { waiting: ['waits for a second Admin', 'queued'], open: ['to pay', 'queued'], done: ['finished', 'ok'], declined: ['declined', 'off'], stopped: ['stopped', 'off'] };
const orders = (n: number) => `${n} ${n === 1 ? 'order' : 'orders'}`;
export async function Payouts({ until }: { until?: string }) {
  const d = await read<Data>('admin', 'payouts', /^\d{4}-\d{2}-\d{2}$/.test(until ?? '') ? { until } : {}), path = `/admin/referrals?view=payouts&until=${d.until}`;
  return (<>
    <section className="panel"><h2>Owed up to {longDay(d.until)}</h2>
      <form className="inline" method="get"><input type="hidden" name="view" value="payouts" /><label className="fl"><span>Everything earned up to</span><input className="input" name="until" type="date" defaultValue={d.until} max={d.today} required /></label><button className="btn btn--sm" type="submit">Show</button></form>
      {!d.owed.length ? <p className="empty">Nothing is owed up to this day.</p> : <><ul className="inv-lines">{d.owed.map((o) => <li key={o.partner + o.token}><b>{o.partner}</b>: {money(o.cents, o.token)} for {orders(o.n)}</li>)}</ul>
        <Do tier="admin" name="payout_run_make" path={path} set={{ until: d.until }} submit="Make the list" done="Made. Pay each one, then note its transfer." confirm={`One statement for each partner and coin. Above $${Number(d.limit_usd)} a second Admin approves the list first. No money is sent by itself.`} /></>}</section>
    <h2>Payout lists</h2>{!d.runs.length && <p className="empty">No list yet.</p>}
    {d.runs.map((r) => { const [word, badge] = STATE[r.status] ?? [r.status, 'off']; return (<section className="panel" key={r.id}><h2>Up to {longDay(day(r.up_to))} <span className={`badge badge--${badge}`}>{word}</span></h2>
      <ul className="facts-line"><li>Made by {r.by ?? 'a former member'} on {longDay(day(r.created_at))}</li>{r.approver && <li>Approved by {r.approver}</li>}</ul>
      {r.rows.map((s) => <div className="payout" key={s.id}><p><b>{s.partner}</b>: {money(s.cents, s.token)} for {orders(s.n)}, statement {statementNo(s.no)}{s.paid_on ? <>. Paid {longDay(day(s.paid_on))}, reference <span className="mono">{s.ref}</span></> : ''}</p>
        <div className="row"><a className="btn btn--sm" href={`/admin/referrals/statement?id=${s.id}`} download>Statement (PDF)</a>
          {r.status === 'open' && !s.paid_on && s.cents > 0 && <Do tier="admin" name="payout_paid" path={path} set={{ id: s.id }} submit="Mark as paid" done="Marked as paid." confirm={`Send ${money(s.cents, s.token)} to ${s.partner} first, then note the transfer here.${s.email ? ' The partner gets an email with the reference.' : ''}`}>
            <label className="fl"><span>Reference of the transfer</span><input className="input" name="ref" required minLength={4} maxLength={120} placeholder="Transaction hash" /></label><label className="fl"><span>Paid on</span><input className="input" name="paid_on" type="date" max={d.today} defaultValue={d.today} required /></label>
            <label className="fl"><span>Paid from</span><select className="input" name="paid_from" defaultValue="1100">{ACCOUNTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label></Do>}</div></div>)}
      {r.status === 'waiting' && <p className="hint">A second Admin approves or declines it under Cards, Approvals.</p>}
      {r.status === 'open' && <Do tier="admin" name="payout_run_stop" path={path} set={{ id: r.id }} submit="Stop this list" confirm="What is not paid is owed again and goes on the next list. What is paid stays." />}</section>); })}
  </>);
}
