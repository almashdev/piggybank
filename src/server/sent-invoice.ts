import 'server-only';
import { call } from '@/lib/db/repo';
import { invoicePdf, payoutPdf, statementNo, type InvoiceDoc, type PayoutDoc } from '@/features/books/paper';

// The files of an invoice to anyone and of a partner's payout statement: for the Admin on the website and in the app, for the payer's page and for the
// email. `door` is the caller's own read, so the database says who may.
type Read = <T>(name: string, p: Record<string, unknown>) => Promise<T>;
export interface Pdf { body: Uint8Array; contentType: string; name: string }
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const file = async (i: InvoiceDoc): Promise<Pdf> => ({ body: await invoicePdf(i), contentType: 'application/pdf', name: `${i.number ?? 'draft-invoice'}.pdf` });
export async function invoiceFile(read: Read, id: string): Promise<Pdf | null> {
  const i = UUID.test(id) ? await read<InvoiceDoc | null>('sent_invoice', { id }) : null;
  return i ? file(i) : null;
}
export async function payoutFile(read: Read, id: string): Promise<Pdf | null> {
  const s = UUID.test(id) ? await read<PayoutDoc | null>('payout_statement', { id }) : null;
  return s ? { body: await payoutPdf(s), contentType: 'application/pdf', name: `${statementNo(s.no)}.pdf` } : null;
}
export type InvoicePage = InvoiceDoc & { address: string | null; incoming: boolean };
/** The payer's page: the key is the only way in. */
export const invoicePage = (key: string, ipKey: string): Promise<InvoicePage | null> => (/^[0-9a-f]{40}$/.test(key) ? call<InvoicePage | null>('sent_invoice_page', { p_key: key, p_ip_key: ipKey }) : Promise.resolve(null));
export const invoicePageFile = async (key: string, ipKey: string): Promise<Pdf | null> => { const i = await invoicePage(key, ipKey); return i ? file(i) : null; };
/** The PDF that goes with the email, made when the email is sent. */
export async function invoiceAttachment(id: string): Promise<{ filename: string; content: string; content_type: string }> {
  const i = await call<InvoiceDoc | null>('sent_invoice_doc', { p_id: id });
  if (!i) throw new Error('The invoice of this email was not found');
  const f = await file(i);
  return { filename: f.name, content: Buffer.from(f.body).toString('base64'), content_type: f.contentType };
}
