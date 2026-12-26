import { test } from 'node:test';
import assert from 'node:assert/strict';
import { longDate, numDate, whenToronto } from './dates.ts';

test('dates are written in Toronto time with our own words, the same on server and browser', () => {
  assert.equal(whenToronto('2026-11-14T15:05:00Z'), 'Nov 14, 10:05');
  assert.equal(longDate('2026-11-14'), 'November 14, 2026');
  assert.equal(numDate('2026-11-14T23:59:00Z'), '14/11/2026');
  assert.equal(whenToronto('2026-07-01T03:30:00Z'), 'Jun 30, 23:30');
  assert.equal(longDate('2026-12-27T02:00:00Z'), 'December 26, 2026');
  assert.equal(whenToronto('2026-12-26T05:00:00Z'), 'Dec 26, 00:00');
  assert.equal(whenToronto(null), '');
  assert.equal(longDate('nope'), '');
});
