import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isInvestorToken, linkTokenOf } from './investor-link.ts';

test('the token is read from the emailed link, a link with a query, or the bare token', () => {
  const t = 'Ab_-'.repeat(10) + 'xyz';
  assert.equal(linkTokenOf(`https://piggybank.cards/investor/in/${t}`), t);
  assert.equal(linkTokenOf(` https://piggybank.cards/investor/in/${t}?x=1 `), t);
  assert.equal(linkTokenOf(t), t);
});
test('a short, long or odd token is refused', () => {
  assert.equal(linkTokenOf('https://piggybank.cards/investor/in/short'), null);
  assert.equal(linkTokenOf(`${'a'.repeat(44)}`), null);
  assert.equal(linkTokenOf('https://piggybank.cards/account/verify?t=' + 'a'.repeat(43)), null);
  assert.equal(isInvestorToken('a'.repeat(43)), true);
  assert.equal(isInvestorToken('a b'), false);
});
