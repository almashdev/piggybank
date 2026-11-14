import { test } from 'node:test';
import assert from 'node:assert/strict';
import { longDate, numDate, whenUtc } from './dates.ts';

test('dates are written in UTC with our own words, the same on server and browser', () => {
  assert.equal(whenUtc('2026-11-14T15:05:00Z'), '14 Nov, 15:05 UTC');
  assert.equal(longDate('2026-11-14'), '14 November 2026');
  assert.equal(numDate('2026-11-14T23:59:00Z'), '14/11/2026');
  assert.equal(whenUtc(null), '');
  assert.equal(longDate('nope'), '');
});
