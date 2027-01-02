import Link from 'next/link';
import { Do, Tiles } from '@/features/portal/ui';
import { F, day, longDay, money } from '@/features/growth/fields';
import { routeName } from '@/features/card/format';
import { read } from '@/lib/server/session';
import type { InvoiceDoc } from '@/features/books/paper';
import { Lines } from './Lines';
import { PayWaits } from './TakePayment';
import { ACCOUNTS, INVOICE_STATE, accountName, askedFirst, type Waits } from './words';

// Invoices to a company or a person outside the licensees (0148): a draft, sent by email with its PDF, then paid by hand or by an exact crypto transfer.
interface Inv extends InvoiceDoc { id: string; buyer_email: string; tax_region: string | null; page_key: string | null; sent_at: string | null; sends: number; void_reason: string | null; by: string | null; incoming: boolean; waiting: Waits | null; payments: Array<{ cents: number; paid_on: string; ref: string | null; account: string }> }
interface Data { currency: string; today: string; seller: { name: string | null; address: string | null; tax_no: string | null }; taxes: Array<{ region: string; label: string; rate_pct: number; included: boolean }>; routes: string[]; due: Record<string, number>; overdue: number; rows: Inv[] }
const PATH = '/admin/books?view=invoices';

function Form({ d, x }: { d: Data; x?: Inv }) {
  const id = (k: string) => `${x?.id ?? 'new'}-${k}`, v = (s: string | null | undefined) => s ?? '';
  return (<Do key={x ? x.id : d.rows.length} tier="admin" name="sent_invoice_save" path={PATH} set={x ? { id: x.id } : {}} submit={x ? 'Save the draft' : 'Save as a draft'} inline={false}><div className="gf">
    <F id={id('n')} label="Company or person"><input className="input" name="buyer_name" defaultValue={v(x?.buyer_name)} required minLength={2} maxLength={120} /></F><F id={id('e')} label="Email"><input className="input" name="buyer_email" type="email" defaultValue={v(x?.buyer_email)} required maxLength={254} /></F>
    <F id={id('t')} label="Their tax number (optional)"><input className="input" name="buyer_tax_no" defaultValue={v(x?.buyer_tax_no)} maxLength={40} /></F><F id={id('a')} label="Their address (optional)" wide><textarea className="input" name="buyer_address" rows={2} defaultValue={v(x?.buyer_address)} maxLength={400} /></F>
    <Lines first={x?.lines.map((l) => ({ text: l.text, qty: String(Number(l.qty)), price: (l.unit_cents / 100).toFixed(2) }))} />
    <F id={id('r')} label="How they pay"><select className="input" name="route" defaultValue={x?.token ? `${x.token}/${x.network}` : ''}><option value="">Bank transfer or another way</option>{d.routes.map((r) => <option key={r} value={r}>{routeName(...(r.split('/') as [string, string]))}</option>)}</select></F>
    <F id={id('c')} label="Currency"><input className="input" name="currency" defaultValue={x?.currency ?? d.currency} pattern="[A-Za-z0-9]{2,10}" maxLength={10} required /></F>
    <F id={id('x')} label="Tax"><select className="input" name="tax_region" defaultValue={v(x?.tax_region)}><option value="">No tax</option>{d.taxes.map((t) => <option key={t.region} value={t.region}>{t.region}: {t.label} {Number(t.rate_pct)}%{t.included ? ', inside the prices' : ''}</option>)}</select></F>
    <F id={id('d')} label="Due on"><input className="input" name="due_on" type="date" min={d.today} defaultValue={day(x?.due_on)} required /></F>
    {(d.routes.length > 0 || !d.taxes.length) && <p className="hint wide">{[d.routes.length ? 'For a crypto payment write the coin as the currency, such as USDT.' : '', d.taxes.length ? '' : 'No tax rule is active. Add one under Tax, codes and invoices.'].filter(Boolean).join(' ')}</p>}
    <F id={id('p')} label="How to pay, in your words (needed without a coin)" wide><textarea className="input" name="pay_note" rows={2} defaultValue={v(x?.pay_note)} maxLength={500} placeholder="Bank details, or who to ask for them" /></F><F id={id('o')} label="Note on the invoice (optional)" wide><textarea className="input" name="note" rows={2} defaultValue={v(x?.note)} maxLength={500} /></F></div></Do>);
}
export async function SentInvoices({ on }: { on?: string }) {
  const d = await read<Data>('admin', 'sent_invoices', {}), due = Object.entries(d.due), gaps = [!d.seller.name && 'company name', !d.seller.address && 'address', !d.seller.tax_no && 'tax number'].filter(Boolean).join(', ');
  return (<>
    <Tiles items={[...(due.length ? due.map(([c, n]) => ({ k: 'To be paid to us', v: money(n, c) })) : [{ k: 'To be paid to us', v: money(0, d.currency) }]), { k: 'Overdue', v: d.overdue, warn: d.overdue > 0 }]} />
    {gaps && <p className="alert">Missing on our invoices: {gaps}. <Link href="/admin/settings">Fill it in under Settings</Link>.</p>}
    <section className="panel"><h2>New invoice</h2><p className="hint">For a company or a person who is not a licensee. It is a draft until you send it: then it gets the next number, goes out by email with its PDF, and is never changed again.</p><Form d={d} /></section>
    {!d.rows.length && <p className="empty">No invoice yet. Write the first one above.</p>}
    {askedFirst(d.rows, on).map((x) => {
      const [word, badge] = INVOICE_STATE[x.status] ?? [x.status, 'off'], c = x.currency, left = x.total_cents - x.paid_cents, open = x.status === 'due' || x.status === 'overdue', rest = left - (x.waiting?.cents ?? 0), noWay = !x.token && !x.pay_note;
      return (<section className="panel" key={x.id}><h2>{x.number ?? 'Draft'}, {x.buyer_name}: {money(x.total_cents, c)} <span className={`badge badge--${badge}`}>{word}</span></h2>
        <ul className="facts-line"><li>{x.buyer_email}</li><li>Due {longDay(day(x.due_on))}</li>{x.tax_label && <li>{x.tax_label} {money(x.tax_cents, c)}{x.tax_included ? ', inside the total' : ''}</li>}{x.sent_at && <li>Sent {longDay(day(x.issued_on))}{x.sends > 1 ? `, ${x.sends} times` : ''}</li>}{x.token && <li>{routeName(x.token, x.network ?? '')}{x.pay_amount ? <>, exactly <b>{Number(x.pay_amount)}</b></> : ''}</li>}{open && x.paid_cents > 0 && <li>Still due <b>{money(left, c)}</b></li>}<li>Made by {x.by ?? 'a former member'}</li></ul>
        <ul className="inv-lines">{x.lines.map((l, n) => <li key={n}>{Number(l.qty)} x {l.text}: {money(l.cents, c)}</li>)}</ul>
        {x.payments.map((p, n) => <p key={n}>Paid {money(p.cents, c)} on {longDay(day(p.paid_on))}, {accountName(p.account)}{p.ref && <>, reference <span className="mono">{p.ref}</span></>}</p>)}
        {x.waiting && <PayWaits w={x.waiting} currency={c} />}
        {x.incoming && <p className="ok-note">A transfer with the exact amount is arriving. It counts once the network confirms it.</p>}{x.void_reason && <p className="hint">Cancelled: {x.void_reason}</p>}
        <div className="row"><a className="btn btn--sm" href={`/admin/books/invoice?id=${x.id}`} download>{x.status === 'draft' ? 'See the PDF' : 'Download the PDF'}</a>{x.page_key && x.status !== 'void' && <a className="btn btn--sm" href={`/invoice/${x.page_key}`} target="_blank" rel="noopener noreferrer">Open the payer&apos;s page</a>}
          {x.status === 'draft' && <>{noWay ? <><button className="btn btn--sm" type="button" disabled title="It does not say how to pay.">Send it</button><span className="hint">It does not say how to pay yet. Open Change the draft: choose a coin, or write how to pay.</span></> : <Do tier="admin" name="sent_invoice_send" path={PATH} set={{ id: x.id }} submit="Send it" confirm={`${money(x.total_cents, c)} to ${x.buyer_name} at ${x.buyer_email}. After this it cannot be changed, only cancelled.`} />}<Do tier="admin" name="sent_invoice_void" path={PATH} set={{ id: x.id }} submit="Remove the draft" done="Removed." confirm="The draft goes. No number was used." /></>}
          {open && <>{rest > 0 && <Do tier="admin" name="sent_invoice_pay" path={PATH} set={{ id: x.id }} submit={x.waiting ? 'Record another payment' : 'Record a payment'} confirm={`${money(rest, c)} is still due${x.waiting ? ' besides what waits' : ''}. Record what arrived.`}>
            <label className="fl"><span>Amount in {c}</span><input className="input" name="amount" inputMode="decimal" defaultValue={(rest / 100).toFixed(2)} required /></label><label className="fl"><span>Arrived on</span><input className="input" name="paid_on" type="date" max={d.today} defaultValue={d.today} required /></label>
            <label className="fl"><span>Arrived in</span><select className="input" name="paid_from" defaultValue={x.token ? '1100' : '1010'}>{ACCOUNTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label><label className="fl"><span>Reference of the payment</span><input className="input" name="ref" required minLength={2} maxLength={120} /></label></Do>}
            <Do tier="admin" name="sent_invoice_again" path={PATH} set={{ id: x.id }} submit="Send the email again" quiet done="Sent again." />
            {!x.waiting && <Do tier="admin" name="sent_invoice_void" path={PATH} set={{ id: x.id }} submit="Cancel the invoice" done="Cancelled." confirm="Its number stays used and the page says it is cancelled. An invoice with a payment cannot be cancelled: correct the payment first."><label className="fl"><span>Why</span><input className="input" name="reason" required minLength={3} maxLength={300} /></label></Do>}</>}</div>
        {x.status === 'draft' && <details><summary>Change the draft</summary><Form d={d} x={x} /></details>}</section>);
    })}
  </>);
}
