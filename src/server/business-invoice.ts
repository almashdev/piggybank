import 'server-only';
import { ledgerPdf } from '@almash/kit/ledger/pdf';
import { call } from '@/lib/db/repo';
import { paidWith } from '@/features/card/format';
import { longDate } from '@/lib/dates';

interface Inv { id: string; number: string; issued_at: string; seller: string; legal_entity: string | null; buyer: string | null; refunded_at: string | null; description: string; price: string; discount: string; promo_code: string | null; tax_label: string | null; tax_rate: string | null; tax_amount: string; tax_included: boolean; total: string; paid: string; token: string; network: string; txid: string | null }
/** One invoice of the signed-in person's own business as a PDF, for the website and the app. The database gives only their own; the buyer
 *  stays masked. */
export async function businessInvoicePdf(sid: string, id: string): Promise<{ name: string; pdf: Uint8Array } | null> {
  const i = (await call<Inv[]>('biz_invoices', { p_sid: sid }).catch(() => [])).find((x) => x.id === id);
  if (!i) return null;
  const n = (v: string) => `${Number(v).toFixed(2)} ${i.token}`;
  const rows = [['Sold by', i.seller], ...(i.legal_entity ? [['Payment collected by', i.legal_entity]] : []), ['Sold to', i.buyer ?? 'A cardholder'], ['For', i.description], ['Price', n(i.price)], ...(Number(i.discount) > 0 ? [[`Discount${i.promo_code ? ` (${i.promo_code})` : ''}`, `-${n(i.discount)}`]] : []),
    ...(i.tax_label ? [[`${i.tax_label} ${Number(i.tax_rate)}%${i.tax_included ? ', included' : ''}`, n(i.tax_amount)]] : []), ['Total', n(i.total)], ['Paid', paidWith(i).text.replace('your', 'the')], ...(i.txid ? [['Transaction', i.txid]] : [])];
  const pdf = await ledgerPdf(`Invoice ${i.number}`, `Issued ${longDate(i.issued_at)}. ${i.refunded_at ? `Refunded ${longDate(i.refunded_at)}` : 'Paid in full'}.`, [{ title: 'Invoice', head: ['Item', 'Value'], rows }]);
  return { name: `invoice-${i.number}.pdf`, pdf };
}
