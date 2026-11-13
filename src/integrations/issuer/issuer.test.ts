import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeIssuer, IssuerDown, issuerFor, liveIssuer, sanitizeCard } from './index.ts';

test('whatever the issuer returns, only the last four digits and whitelisted fields leave the adapter', () => {
  const c = sanitizeCard({ id: 'c1', number: '4111 1111 1111 1234', cvv: '123', pin: '0000', expiry: '12/30', status: 'active', balance: '10.00', currency: 'usd',
    transactions: [{ at: 't', merchant: 'Shop 4111111111111234', amount: '-1.00', currency: 'usd', cvv: '9' }] })!;
  const out = JSON.stringify(c);
  assert.equal(c.last4, '1234');
  assert.doesNotMatch(out, /4111|cvv|pin|expiry|"123"|0000/);
  assert.deepEqual(Object.keys(c).sort(), ['balance', 'currency', 'last4', 'ref', 'status', 'transactions']);
  assert.equal(sanitizeCard(null), null);
});
test('the test issuer gives each email its own stable card, and never a full number', async () => {
  const i = fakeIssuer(false);
  const a = await i.cardFor('amy@example.test'), a2 = await i.cardFor('AMY@example.test'), b = await i.cardFor('ben@example.test');
  assert.deepEqual(a, a2);
  assert.notEqual(a!.ref, b!.ref);
  assert.doesNotMatch(JSON.stringify(a), /\d{4}[ -]?\d{4}[ -]?\d{4}/);
  await i.setFrozen(a!.ref, true);
  assert.equal((await i.cardFor('amy@example.test'))!.status, 'frozen');
  await i.setFrozen(a!.ref, false);
});
test('a down issuer throws, the live client fails closed, off means no issuer', async () => {
  await assert.rejects(fakeIssuer(true).cardFor('amy@example.test'), IssuerDown);
  await assert.rejects(liveIssuer().cardFor('amy@example.test'), IssuerDown);
  assert.equal(issuerFor('off', false), null);
});
