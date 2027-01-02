import assert from 'node:assert/strict';
import { test } from 'node:test';
import { invoicePdf, payoutPdf, statementNo, sum, taxWords, type InvoiceDoc } from './paper.ts';

const INV: InvoiceDoc = { number: 'INV-000012', status: 'due', buyer_name: 'Example Travel Ltd', buyer_address: '1 Example Street\nToronto', buyer_tax_no: null, lines: [{ text: 'Support in January', qty: 2, unit_cents: 50000, cents: 100000 }], currency: 'CAD', subtotal_cents: 100000, tax_label: 'HST', tax_rate: '13.000', tax_included: false, tax_cents: 13000, total_cents: 113000, paid_cents: 0,
  due_on: '2027-01-31', issued_on: '2027-01-02', paid_on: null, note: null, pay_note: null, token: null, network: null, pay_amount: null, seller_name: 'PiggyBank', seller_address: null, seller_tax_no: null };
const pages = async (b: Uint8Array) => { const { PDFDocument } = await import('pdf-lib'); const d = await PDFDocument.load(b); return [d.getPageCount(), d.getTitle()]; };
test('an invoice and a statement are PDFs with their number as the title, longer ones on more pages', async () => {
  assert.deepEqual(await pages(await invoicePdf(INV)), [1, 'Invoice INV-000012']);
  assert.deepEqual(await pages(await invoicePdf({ ...INV, number: null, status: 'draft' })), [1, 'Draft invoice']);
  const long = await pages(await invoicePdf({ ...INV, lines: Array.from({ length: 20 }, () => ({ text: 'long words '.repeat(18), qty: 1, unit_cents: 1, cents: 1 })), note: 'n'.repeat(500), pay_note: 'p'.repeat(500) }));
  assert.ok(Number(long[0]) > 1);
  const s = { no: 12, partner: 'Example Partner', code: 'example', token: 'USDT', up_to: '2026-12-31', paid_on: null, ref: null, seller: 'PiggyBank', seller_address: null, cents: 500, lines: [{ on: '2026-12-01', base: '50', rate_pct: '10', amount: '5' }] };
  assert.deepEqual(await pages(await payoutPdf(s)), [1, 'Payout statement PS-000012']);
});
test('letters the font does not have never stop an invoice', async () => {
  await invoicePdf({ ...INV, buyer_name: 'Łódź Żółć Ltd, 東京', lines: [{ text: 'Café, naïve, Ω\t', qty: 1, unit_cents: 1, cents: 1 }] });
});
test('amounts and tax read as they are', () => {
  assert.equal(sum(113000, 'CAD'), '1,130.00 CAD'); assert.equal(taxWords(INV), 'HST 13%'); assert.equal(taxWords({ ...INV, tax_included: true }), 'HST 13%, included'); assert.equal(statementNo(7), 'PS-000007');
});
