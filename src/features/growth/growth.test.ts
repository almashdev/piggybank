import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holidaysBetween, plan, torontoToday } from './holidays.ts';
import { growthMayOpen } from './role.ts';
import { visitorCountry } from './country.ts';

test('holidays come in order, across the new year, and each has one key', () => {
  const h = holidaysBetween('2026-12-10', 21).map((x) => `${x.name} ${x.on}`);
  assert.deepEqual(h, ['Christmas Day 2026-12-25', 'Boxing Day 2026-12-26']);
  assert.ok(holidaysBetween('2026-12-24', 21).some((x) => x.key === 'new-years-day-2027'));
  const year = holidaysBetween('2026-01-01', 364);
  assert.equal(new Set(year.map((x) => x.key)).size, year.length);
  assert.equal(year.find((x) => x.name === 'Black Friday')!.on, '2026-11-27');
  assert.equal(year.find((x) => x.name === "Mother's Day")!.on, '2026-05-10');
  assert.ok(!year.some((x) => /Good Friday|Remembrance|Reconciliation/.test(x.name)));
});
test('a draft fits the rules of a campaign and makes no offer nobody approved', () => {
  for (const x of holidaysBetween('2026-01-01', 364)) { assert.ok(x.subject.length >= 5 && x.subject.length <= 90 && x.heading.length <= 120 && x.body.length >= 20); assert.doesNotMatch(x.body, /%|free|discount|\[/i); assert.match(x.key, /^[a-z0-9-]{3,60}$/); }
  assert.equal(plan("New Year's Day", '2027-01-01').key, 'new-years-day-2027');
  assert.equal(torontoToday(new Date('2027-01-01T03:00:00Z')), '2026-12-31');
});
test('a growth person opens the pages of the role only', () => {
  for (const p of ['/staff/growth', '/staff/social', '/staff/social/media', '/staff/visitors', '/staff/agents', '/staff/academy/learn', '/staff/guide', '/staff/agreement']) assert.equal(growthMayOpen(p), true, p);
  for (const p of ['/staff', '/staff/leads', '/staff/growthx', '/staff/cardholders/1', '/staff/inbox']) assert.equal(growthMayOpen(p), false, p);
});
test('a country is believed only with the proxy\'s own mark, and only as two letters', () => {
  const h = (o: Record<string, string>) => new Headers(o);
  assert.equal(visitorCountry(h({ 'cf-ipcountry': 'CA', 'cf-ray': '8c1-YYZ' })), 'CA');
  assert.equal(visitorCountry(h({ 'cf-ipcountry': 'CA' })), null);
  for (const c of ['XX', 'T1', 'ca1', '', '<b>']) assert.equal(visitorCountry(h({ 'cf-ipcountry': c, 'cf-ray': 'x' })), null, c);
});
