import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statementCsv, statementPdf, type Statement } from './statement.ts';

const tx = (id: string, at: string, cents: number) => ({ id, at, settled_at: at, kind: 'purchase', status: 'settled', merchant: 'CORNER SHOP', merchant_id: 'm_1', mcc: 5411, category: 'Groceries', amount_cents: cents, currency: 'USD', refunded_cents: 0,
  card: 'Main ··1234', card_id: null, decline_code: null, decline: null, points: 10, dispute: null, dispute_until: null });
const s: Statement = { month: '2026-12', holder: 'amy@example.test', opening_cents: 0, closing_cents: 8600, points_earned: 10, points_used: 0,
  topups: [{ at: '2026-12-01T15:00:00Z', sent: '100 USDT', network: 'TRC20', gross_cents: 10000, fee_cents: 400, net_cents: 9600 }],
  lines: [{ at: '2026-12-01T15:00:00Z', memo: 'Top-up USDT on TRC20', kind: 'topup', cents: 9600, balance_cents: 9600, tx: 'd1' }, { at: '2026-12-02T15:00:00Z', memo: 'Paid: CORNER SHOP', kind: 'card_settle', cents: -1000, balance_cents: 8600, tx: 't1' }],
  transactions: [tx('t1', '2026-12-02T15:00:00Z', -1000) as unknown as Statement['transactions'][number]] };

test('the CSV carries top-ups with their fee, in order, beside the payments', () => {
  const rows = statementCsv(s).trim().split('\r\n');
  assert.equal(rows.length, 3);
  assert.ok(rows[0]!.startsWith('"date","posted_date","merchant","mcc","category","amount"') && rows[0]!.endsWith('"type","fee"'));
  assert.match(rows[1]!, /"Top-up 100 USDT on TRC20".*"96\.00".*"96\.00","Top-up","4\.00"$/);
  assert.match(rows[2]!, /"CORNER SHOP".*"-10\.00".*"86\.00","Payment",""$/);
});
test('a month with only a top-up is still a statement', () => {
  assert.equal(statementCsv({ ...s, transactions: [], lines: [s.lines[0]!] }).trim().split('\r\n').length, 2);
});
test('the PDF is made for the same facts', async () => {
  const b = await statementPdf(s);
  assert.equal(Buffer.from(b.slice(0, 4)).toString(), '%PDF');
});
