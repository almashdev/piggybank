import { paidWith } from '@/features/card/format';
import { longDate } from '@/lib/dates';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { call } from '@/lib/db/repo';
import { getHolder } from '@/server/account';

// One invoice, as a page that prints cleanly (the browser's Print makes the PDF). A person sees only their own.
interface Inv { id: string; number: string; issued_at: string; seller: string; legal_entity: string | null; buyer: string | null; refunded_at: string | null; description: string; price: string; discount: string; promo_code: string | null;
  tax_label: string | null; tax_rate: string | null; tax_amount: string; tax_included: boolean; total: string; paid: string; token: string; network: string; txid: string | null }
const n = (v: string) => Number(v).toFixed(2);
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const i = await call<Inv | null>('ch_invoice', { p_sid: h.sid, p_id: id });
  if (!i) notFound();
  return (<>
    <p><Link href="/account/concierge">Back to your requests</Link></p>
    <p className="kicker">Invoice</p><h1>{i.number}</h1>
    <p className="muted">Issued {longDate(i.issued_at)} · {i.refunded_at ? `refunded ${longDate(i.refunded_at)}` : 'paid in full'}</p>
    <table className="facts"><tbody>
      <tr><th scope="row">Sold by</th><td>{i.seller}{i.legal_entity ? <small>Payment collected by {i.legal_entity}</small> : null}</td></tr>
      <tr><th scope="row">Sold to</th><td>{i.buyer ?? 'You'}</td></tr>
      <tr><th scope="row">For</th><td>{i.description}</td></tr>
      <tr><th scope="row">Price</th><td>{`${n(i.price)} ${i.token}`}</td></tr>
      {Number(i.discount) > 0 && <tr><th scope="row">Discount{i.promo_code ? ` (${i.promo_code})` : ''}</th><td>{`-${n(i.discount)} ${i.token}`}</td></tr>}
      {i.tax_label && <tr><th scope="row">{i.tax_label} {Number(i.tax_rate)}%{i.tax_included ? ' (included in the price)' : ''}</th><td>{`${n(i.tax_amount)} ${i.token}`}</td></tr>}
      <tr><th scope="row">Total</th><td><strong>{`${n(i.total)} ${i.token}`}</strong></td></tr>
      <tr><th scope="row">Paid</th><td className={paidWith(i).crypto ? 'mono' : undefined}>{paidWith(i).text}{paidWith(i).crypto && <small>The last digits are the remainder that matched your payment to this order.</small>}</td></tr>
      {i.txid && <tr><th scope="row">Transaction</th><td className="mono" style={{ overflowWrap: 'anywhere' }}>{i.txid}</td></tr>}
    </tbody></table>
    <p className="hint">To keep a copy, use your browser&apos;s Print and choose Save as PDF.</p>
  </>);
}
