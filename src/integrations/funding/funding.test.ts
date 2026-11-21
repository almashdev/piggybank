import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeFunding, FundingDown, fundingFor, liveFunding } from './index.ts';

test('the fake gives stable rates and one stable address per person and asset', async () => {
  const f = fakeFunding();
  assert.equal((await f.rate('USDT')).usd, 1);
  const a = await f.address('h1', 'usdt-trc20'), b = await f.address('h1', 'usdt-trc20'), c = await f.address('h2', 'usdt-trc20');
  assert.equal(a.address, b.address);
  assert.notEqual(a.address, c.address);
  assert.match(a.address, /^TEST[0-9A-F]{30}$/);
});
test('the live client fails closed; off means none', async () => {
  await assert.rejects(liveFunding().rate('BTC'), FundingDown);
  assert.equal(fundingFor('off'), null);
});
