import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { isoDay } from '@almash/kit/src/time/clock.ts';
import { dueToronto, longDate, numDate, whenToronto } from './dates.ts';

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

test('at 9 p.m. in Toronto it is still that day, and a task due at the end of a day names that day', () => {
  const nine = '2027-02-01T02:00:00Z';   // January 31, 21:00 in Toronto: also the last evening of a month
  assert.equal(isoDay(nine), '2027-01-31');
  assert.equal(longDate(nine), 'January 31, 2027');
  assert.equal(dueToronto('2026-12-25T05:00:00Z'), 'Dec 24');
  assert.equal(dueToronto('2026-07-02T04:00:00Z'), 'Jul 1');
  assert.equal(dueToronto('2026-12-25T15:30:00Z'), 'Dec 25, 10:30');
});
test('no page takes the day from a moment by cutting its text: that is the day in Greenwich, which is tomorrow after 7 p.m.', () => {
  const root = join(import.meta.dirname, '../..');
  // days counted from a day are days, and the salt of the visitor count turns at any hour
  const fine = /T(00:00:00|12:00:00)Z|visitDay|ipSalt/, bad = /(new Date\(\)|\bnow|\bd)\.toISOString\(\)\.slice\(0, (7|10)\)|(_at|\.at)\b\)?!?\??\.slice\(0, (7|10)\)|(new Date\(\)|\b(now|from|today))\.get(UTC)?(FullYear|Month|Date|Day)\(/;
  const found = ['src', 'apps/piggybank-native/src'].flatMap((dir) => (readdirSync(join(root, dir), { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/\.test\.ts$/.test(f) && !f.endsWith('holidays.ts')).flatMap((f) => readFileSync(join(root, dir, f), 'utf8').split('\n').filter((l) => bad.test(l) && !fine.test(l)).map((l) => `${dir}/${f}: ${l.trim().slice(0, 120)}`)));
  assert.deepEqual(found, []);
});
