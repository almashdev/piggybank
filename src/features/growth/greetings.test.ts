import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { greetingWords } from '@almash/kit/greetings/model';
import { renderEmail } from '../../../emails/src/templates.ts';
import { placeName } from '../../lib/device.ts';

const mail = (points: number, solemn = false) => {
  const w = greetingWords({ name: 'Sam', greeting: 'Merry Christmas', message: 'from all of us, we wish you a warm and peaceful Christmas.', solemn, points, offer: {} });
  return renderEmail('holiday_greeting', { greeting: w.subject, hello: w.hello, message: w.message, points: w.points, solemn: solemn ? 'yes' : '', terms: 'https://x.example.test/rewards-terms' },
    { site: 'https://x.example.test', postalAddress: '1 Example Street', supportEmail: 'help@example.test' }, 'https://x.example.test/unsubscribe?t=1');
};
test('a greeting without points never names points, rewards or a gift (REQ-088)', () => {
  const yes = mail(100);
  assert.match(yes.text, /A small gift for you: 100 points, already in your account\./);
  for (const m of [mail(0), mail(0, true), mail(100, true)]) for (const part of [m.subject, m.html, m.text]) assert.doesNotMatch(part, /point|reward|gift/i);
});
test('the countries of the database have the names a sign-in keeps', () => {
  const rows = [...readFileSync(new URL('../../../db/migrations/0141_greeting_places.sql', import.meta.url), 'utf8').matchAll(/\('([A-Z]{2})', '((?:[^']|'')+)'\)/g)];
  assert.equal(rows.length, 250);
  for (const [, code, name] of rows) assert.equal(placeName(code), name!.replaceAll("''", "'"), code);
});
