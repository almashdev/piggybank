import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthName, monthsSince } from './months.ts';

test('months run from now back to the first one, across a new year', () => {
  assert.deepEqual(monthsSince('2026-11', '2027-01'), ['2027-01', '2026-12', '2026-11']);
  assert.deepEqual(monthsSince('2027-01', '2027-01'), ['2027-01']);
  assert.deepEqual(monthsSince('2027-05', '2027-01'), ['2027-01']);
  assert.equal(monthsSince('2001-01', '2027-01').length, 60);
  assert.equal(monthName('2026-12'), 'December 2026');
});
