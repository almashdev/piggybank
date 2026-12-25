import { test } from 'node:test';
import assert from 'node:assert/strict';
import { containsPan, issuerAdapter, sanitizeCard } from './index.ts';
import { normalizeEvent, sign, verify } from './normalize.ts';
import { testPan } from './fake.ts';
import { combined } from '../screening/index.ts';

const wire = { decide: { decide: async () => ({ approve: true }) }, deliver: async () => {} };
test('whatever an issuer returns, only the last four digits and whitelisted fields leave', () => {
  const c = sanitizeCard({ id: 'c1', number: '4111 1111 1111 1234', cvv: '123', pin: '0000', expiry: '12/30', status: 'active', balance: '10.00', currency: 'usd' })!;
  const out = JSON.stringify(c);
  assert.equal(c.last4, '1234');
  assert.doesNotMatch(out, /4111|cvv|pin|expiry|"123"|0000/);
  assert.deepEqual(Object.keys(c).sort(), ['balance', 'currency', 'last4', 'ref', 'status']);
  assert.equal(sanitizeCard(null), null);
});
test('the PAN guard finds Luhn-valid card numbers, with spaces or dashes, and ignores other long numbers', () => {
  assert.ok(containsPan('card 4000 0000 0000 0002 here'));
  assert.ok(containsPan(testPan('card_abc')));
  assert.ok(containsPan('4000-0000-0000-0002'));
  assert.equal(containsPan('order 1234567890123 total'), false);
  assert.equal(containsPan('$1,234,567.89 at 2026-11-20'), false);
});
test('test card numbers are in the 4000 00 test range and Luhn valid', () => {
  const p = testPan('card_x');
  assert.match(p, /^400000\d{10}$/);
  assert.ok(containsPan(p));
});
test('the event reader keeps only known fields and hides a number in a merchant name', () => {
  const e = normalizeEvent({ eventId: 'evt_1', type: 'authorization.approved', authId: 'auth_1', cardId: 'card_1', amount: 100, mcc: 5411, merchant: { name: 'SHOP 4000000000000002' }, pan: '4000000000000002' });
  assert.doesNotMatch(JSON.stringify(e), /4000000000000002|pan/);
  assert.throws(() => normalizeEvent({ eventId: 'evt_2', type: 'authorization.approved', authId: 'a', cardId: 'card_1', amount: -1 }));
  assert.throws(() => normalizeEvent({ eventId: 'evt_3', type: 'transaction.cleared', txId: 'tx_1', cardId: 'card_1', amount: 1.5 }));
});
test('a balance correction may go down; a payment, a refund and a fee may not', () => {
  assert.equal((normalizeEvent({ eventId: 'evt_4', type: 'balance.adjusted', cardholderId: 'ch_1', amount: -250, reason: 'x' }) as { amount: number }).amount, -250);
  assert.throws(() => normalizeEvent({ eventId: 'evt_5', type: 'balance.adjusted', cardholderId: 'ch_1', amount: -0.5 }));
  for (const type of ['fee.charged', 'transaction.refund', 'transaction.cleared']) assert.throws(() => normalizeEvent({ eventId: 'evt_6', type, txId: 'tx_1', cardId: 'card_1', cardholderId: 'ch_1', amount: -250 }), type);
});
test('the reader passes on the output of a deposit and the last-settlement flag', () => {
  const d = { eventId: 'evt_7', type: 'deposit.seen', depositId: 'dep_1', cardholderId: 'ch_1', asset: 'btc-bitcoin', address: 'a', txHash: 'h', amount: '1' };
  assert.equal((normalizeEvent({ ...d, outputIndex: 2 }) as { outputIndex?: number }).outputIndex, 2);
  assert.equal('outputIndex' in normalizeEvent({ ...d, outputIndex: '2' }), false);
  const c = { eventId: 'evt_8', type: 'transaction.cleared', txId: 'tx_1', cardId: 'card_1', amount: 5 };
  assert.equal((normalizeEvent({ ...c, final: false }) as { final?: boolean }).final, false);
  assert.equal('final' in normalizeEvent({ ...c, final: 'no' }), false);
});
test('a screening word we do not know goes to a person; no word stays no word', () => {
  const d = { eventId: 'evt_9', type: 'deposit.seen', depositId: 'dep_1', cardholderId: 'ch_1', asset: 'btc-bitcoin', address: 'a', txHash: 'h', amount: '1' };
  const s = (screening?: unknown) => (normalizeEvent({ ...d, ...(screening === undefined ? {} : { screening }) }) as { screening?: string }).screening;
  for (const w of ['clear', 'review', 'blocked']) assert.equal(s(w), w);
  for (const w of ['pending', 'flagged', 'rejected', 'CLEAR', 7, {}]) assert.equal(s(w), 'review', String(w));
  for (const w of [undefined, null, '']) assert.equal(s(w), undefined);
});
test('the worse of two screening answers counts, and a missing answer of ours never hides the issuer\'s', () => {
  assert.equal(combined('blocked', 'pending'), 'blocked'); assert.equal(combined('review', 'clear'), 'review'); assert.equal(combined('clear', 'blocked'), 'blocked');
  assert.equal(combined('clear', 'pending'), 'pending'); assert.equal(combined('clear', null), 'clear'); assert.equal(combined(null, null), 'pending'); assert.equal(combined(undefined, 'clear'), 'clear');
});
test('signatures: fail closed without a secret, refuse a short one', () => {
  assert.equal(verify(undefined, sign('x'.repeat(32), '{}'), '{}'), false);
  assert.equal(verify('short', sign('short', '{}'), '{}'), false);
  assert.ok(verify('x'.repeat(32), sign('x'.repeat(32), '{}'), '{}'));
});
test('live mode is Blowfish and fails closed; off means no issuer', async () => {
  const b = issuerAdapter('live', wire)!;
  assert.equal(b.name, 'blowfish');
  await assert.rejects(b.issueCard({ cardholderId: 'c', type: 'virtual', design: 'piglet', limits: { perTx: 1, daily: 1, monthly: 1 }, idempotencyKey: 'k' }));
  assert.equal(b.verifyWebhook({ 'x-pb-issuer-signature': sign('x'.repeat(32), '{}') }, Buffer.from('{}')), false);
  assert.equal(issuerAdapter('off', wire), null);
});
