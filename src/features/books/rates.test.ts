import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bankRates } from './rates.ts';

test('the public rate source: good rows are kept, and an answer in another shape stores nothing', () => {
  assert.deepEqual(bankRates({ observations: [{ d: '2026-12-22', FXUSDCAD: { v: '1.3812' } }, { d: '2026-12-23', FXUSDCAD: { v: '' } }, { d: 'yesterday', FXUSDCAD: { v: '1.4' } }, { d: '2026-12-24' }] }), [{ day: '2026-12-22', rate: '1.3812' }]);
  for (const j of [null, {}, { observations: 'x' }, { observations: [{ d: '2026-12-22', FXUSDCAD: 1.38 }] }, '<html>']) assert.deepEqual(bankRates(j), []);
});
