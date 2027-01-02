import '@/styles/outside.css';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { networkName } from '@/features/card/format';
import { ipHash } from '@/lib/server/session';
import { dayWords, sum, taxWords } from '@/features/books/paper';
import { invoicePage } from '@/server/sent-invoice';

// An invoice of ours for the company or person who pays it, opened with the private link from the email. The receiving address of a crypto payment is
// shown here only, never in an email. A wrong link is a plain 404.
export const metadata = { title: 'Your invoice', robots: { index: false, follow: false }, referrer: 'no-referrer' as const };
export const dynamic = 'force-dynamic';
export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params, i = await invoicePage(key, await ipHash());
  if (!i) notFound();
  const open = i.status === 'due' || i.status === 'overdue', left = i.total_cents - i.paid_cents, c = i.currency;
  return (<>
    <header className="site-head"><div className="wrap"><Link className="logo" href="/" aria-label="PiggyBank home"><b>Piggy</b>Bank<i /></Link><Link className="btn btn--sm" href="/contact">Help</Link></div></header>
    <main id="main" className="wrap narrow page desk">
      <p className="kicker">For {i.buyer_name}</p><h1>Invoice <span className="inv-no">{i.number}</span></h1>
      <p className="lead">{i.status === 'paid' ? `Paid on ${dayWords(i.paid_on)}. Thank you.` : i.status === 'void' ? 'This invoice is cancelled. There is nothing to pay.' : i.incoming ? 'Your payment is arriving. It counts once the network confirms it.' : `${sum(left, c)} is due ${i.status === 'overdue' ? 'since' : 'by'} ${dayWords(i.due_on)}.`}</p>
      {open && i.address && !i.incoming && <section><h2>Pay in {i.token}</h2>
        <table className="facts"><tbody><tr><th scope="row">Send exactly</th><td className="mono">{Number(i.pay_amount)} {i.token}</td></tr><tr><th scope="row">Network</th><td>{networkName(i.network ?? '')}</td></tr><tr><th scope="row">To this address</th><td className="mono inv-addr">{i.address}</td></tr></tbody></table>
        <p className="hint">The last digits tell us which invoice you pay, so send the exact amount after network fees. We never send an address by email: trust only this page.</p></section>}
      {open && i.pay_note && <section><h2>{i.address ? 'More about paying' : 'How to pay'}</h2><p className="inv-note">{i.pay_note}</p></section>}
      <h2>What it is for</h2>
      <div className="scroll"><table className="tbl partner-rows"><thead><tr><th scope="col">For</th><th scope="col">How many</th><th scope="col">Price</th><th scope="col">Amount</th></tr></thead>
        <tbody>{i.lines.map((l, n) => <tr key={n}><td data-label="For"><span className="inv-text">{l.text}</span></td><td data-label="How many">{Number(l.qty)}</td><td data-label="Price">{sum(l.unit_cents, c)}</td><td data-label="Amount">{sum(l.cents, c)}</td></tr>)}</tbody></table></div>
      <table className="facts"><tbody>
        {i.tax_label && <>{!i.tax_included && <tr><th scope="row">Before tax</th><td>{sum(i.subtotal_cents, c)}</td></tr>}<tr><th scope="row">{taxWords(i)}</th><td>{sum(i.tax_cents, c)}</td></tr></>}
        <tr><th scope="row">Total</th><td><b>{sum(i.total_cents, c)}</b></td></tr>
        {open && i.paid_cents > 0 && <tr><th scope="row">Paid so far</th><td>{sum(i.paid_cents, c)}</td></tr>}
        <tr><th scope="row">From</th><td>{i.seller_name}{i.seller_address && <small>{i.seller_address}</small>}{i.seller_tax_no && <small>Tax number {i.seller_tax_no}</small>}</td></tr>
        <tr><th scope="row">Sent</th><td>{dayWords(i.issued_on)}</td></tr>
      </tbody></table>
      {i.note && <p className="inv-note">{i.note}</p>}
      <p className="inv-get"><a className="btn" href={`/invoice/${key}/pdf`} download>Download the PDF</a></p>
      <p className="hint">Keep this link private: anyone who has it can see this invoice. A question? <Link href="/contact">Write to us</Link>.</p>
    </main>
  </>);
}
