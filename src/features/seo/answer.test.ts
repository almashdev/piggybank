import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coinAnswer } from './answer.ts';
import { coinBySlug } from '../../lib/seo-grid/crypto.ts';
import { DATA } from '../site/figures.fixture.ts';

test('a coin page answers yes with its routes, or says what to swap into, from the live table', () => {
  const yes = coinAnswer(coinBySlug('tether')!, DATA)!; assert.ok(yes.yes); assert.match(yes.text, /^Yes\. .* on TRON \(TRC20\)\. The fee is 4%.*\$1,041\.67/);
  const no = coinAnswer(coinBySlug('uniswap')!, DATA)!; assert.ok(!no.yes); assert.match(no.text, /^Swap it first\. The card tops up with USDT\./);
  assert.equal(coinAnswer(coinBySlug('tether')!, null), null);
});
