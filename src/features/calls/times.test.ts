import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as web from './times.ts';
import * as app from '../../../apps/piggybank-native/src/call-times.ts';

for (const [name, t] of [['website', web], ['app', app]] as const) {
  test(`${name}: a call is said in the guest's own time zone, with Toronto's beside it`, () => {
    assert.equal(t.callWhen('2027-01-05T15:00:00Z', 'Europe/Paris'), 'Tuesday, January 5 at 16:00, Paris time (10:00 in Toronto)');
    assert.equal(t.callWhen('2027-01-05T15:00:00Z', 'America/Toronto'), 'Tuesday, January 5 at 10:00, Toronto time');
    assert.equal(t.callWhen('2027-01-05T15:00:00Z', 'America/New_York'), 'Tuesday, January 5 at 10:00, New York time');
    assert.equal(t.callWhen('2027-01-05T20:00:00Z', 'Asia/Tokyo'), 'Wednesday, January 6 at 05:00, Tokyo time (Tuesday, January 5, 15:00 in Toronto)');
    assert.equal(t.callWhen('2027-01-06T05:00:00Z', 'UTC'), 'Wednesday, January 6 at 05:00, UTC time (00:00 in Toronto)');
  });
  test(`${name}: a zone nobody knows becomes ours`, () => { assert.equal(t.zoneOr('Mars/Base'), 'America/Toronto'); assert.equal(t.zoneOr(null), 'America/Toronto'); assert.equal(t.zoneOr('Asia/Kolkata'), 'Asia/Kolkata'); });
  test(`${name}: free times stand under the day of the guest`, () => {
    assert.deepEqual(t.slotDays(['2027-01-05T15:00:00Z', '2027-01-05T15:30:00Z', '2027-01-06T15:00:00Z'], 'Asia/Tokyo'), [
      { day: 'Wednesday, January 6', slots: [['2027-01-05T15:00:00Z', '00:00'], ['2027-01-05T15:30:00Z', '00:30']] }, { day: 'Thursday, January 7', slots: [['2027-01-06T15:00:00Z', '00:00']] }]);
    assert.deepEqual(t.slotDays([], 'UTC'), []);
  });
}
test('the app says what the website says: the same text below the first lines', async () => {
  const { readFileSync } = await import('node:fs');
  const read = (p: string, n: number) => readFileSync(new URL(p, import.meta.url), 'utf8').split('\n').slice(n).join('\n');
  assert.equal(read('../../../apps/piggybank-native/src/call-times.ts', 1), read('./times.ts', 2));
});
test('only a short clean first name goes into an email', () => {
  for (const [typed, said] of [['Bo Example', 'Bo'], ['  Zoë-Anne O’Neil ', 'Zoë-Anne'], ["D'Arcy", "D'Arcy"], ['', null], [null, null], ['Win 500 now', null], ['https://bad.example.test', null], ['Visit bad.example.test', null],
    ['a@b.example.test', null], ['<b>Bo</b>', null], ['A'.repeat(40), null], ['Dear customer your account was closed, answer with your recovery phrase', null]] as const) assert.equal(web.guestName(typed), said, String(typed));
});
