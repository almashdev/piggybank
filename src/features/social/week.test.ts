import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, dayOf, weekOf } from './week.ts';

test('a week starts on Monday, over a month and a year end', () => {
  assert.equal(weekOf('2026-12-24T10:00:00Z'), '2026-12-21');
  assert.equal(weekOf('2026-12-21T00:00:00Z'), '2026-12-21');
  assert.equal(weekOf('2026-12-27T23:59:00+00:00'), '2026-12-21');
  assert.equal(weekOf('2027-01-01T00:00:00Z'), '2026-12-28');
  assert.equal(addDays('2026-12-28', 6), '2027-01-03');
  assert.equal(dayOf('2026-12-24', true), 'Thu 24 Dec');
});
