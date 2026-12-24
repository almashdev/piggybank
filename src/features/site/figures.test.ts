import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conciergeExample, fillTokens, feeRows, howToGet, pct, referralEarns, rewards, tierRows, topUp, usd } from './figures.ts';
import { DATA } from './figures.fixture.ts';

test('a top-up quote matches the database sum: $1,000 on the card is $1,041.67 sent, fee $41.67', () => {
  assert.deepEqual(topUp('target', 100_000, 400), { send: 104_167, fee: 4_167, net: 100_000 });
  assert.deepEqual(topUp('send', 100_000, 400), { send: 100_000, fee: 4_000, net: 96_000 });
  assert.deepEqual(topUp('target', 100_000, 0), { send: 100_000, fee: 0, net: 100_000 });
});
test('rewards stop at the monthly cap and carry the top-up fee beside them', () => {
  assert.deepEqual(rewards(1_000_000, { rate: 1, cap_pts: 5000 }, 0.5, 400), { points: 5000, capped: true, value: 2500, fee: 41_667 });
  assert.equal(rewards(1_000_000, { rate: 4, cap_pts: null }, 0.5, 400).points, 40_000);
  assert.equal(referralEarns(3, 100_000, 25), 750);
});
test('money and percentages read plainly', () => {
  assert.equal(usd(104_167), '$1,041.67'); assert.equal(usd(9900), '$99'); assert.equal(usd(9900, true), '$99.00'); assert.equal(usd(-250), '-$2.50');
  assert.equal(pct(400), '4%'); assert.equal(pct(25), '0.25%');
});
test('how to reach a tier follows the table', () => {
  assert.equal(howToGet(DATA.tiers[0]!), 'Every account starts here');
  assert.equal(howToGet(DATA.tiers[1]!), 'Spend $5,000 in 90 days, or pay $99 a year');
  assert.equal(howToGet(DATA.tiers[2]!), 'Spend $25,000 in 90 days, or pay $799 once');
  assert.ok(tierRows(DATA).every((r) => r.values.length === 3));
  assert.equal(feeRows({ ...DATA, fee_bps: 350 })[0]!.value, '3.5%');
});
test('a guide fills its tokens, and an unknown one stays visible', () => {
  const s = fillTokens('{fee} of $1,000: {send_1000}. {declines_table} {nope}', DATA);
  assert.match(s, /^4% of \$1,000: \$1,041\.67\./); assert.match(s, /Top up at least the missing amount/); assert.match(s, /\{nope\}$/);
  assert.deepEqual(conciergeExample(DATA), { retail: 61_200, price: 45_900 });
});
