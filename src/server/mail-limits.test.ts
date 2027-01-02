import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GOOD_FOR, goodUntil } from './mail-limits.ts';

test('an email that names a time limit in minutes has that limit', () => {
  const now = Date.parse('2026-12-26T12:00:00Z');
  assert.equal(goodUntil('cardholder_magic_link', {}, now), '2026-12-26T12:20:00.000Z');
  assert.equal(goodUntil('concierge_quote_reminder', { minutes: 12 }, now), '2026-12-26T12:12:00.000Z');
  assert.equal(goodUntil('lead_welcome', {}, now), undefined);
});
test('every template whose words run out is on the list, with the minutes it names', () => {
  const src = ['templates', 'investor', 'card'].map((f) => readFileSync(new URL(`../../emails/src/${f}.ts`, import.meta.url), 'utf8')).join('\n');
  const found: Record<string, number | 'minutes'> = {};
  for (const m of src.matchAll(/^ {2}([a-z_0-9]+): (\(x|\(\)|\{ subject)([\s\S]*?)(?=^ {2}[a-z_0-9]+: |^\})/gm)) {
    const code = m[1]!, body = m[3]!;
    const n = /link works once,? (?:and )?for (\d+) minutes/.exec(body), h = /link works once,? (?:and )?for one hour/.test(body);
    if (n) found[code] = Number(n[1]); else if (h) found[code] = 60; else if (/v\(x, 'minutes'[^)]*\)\} minutes(?! to)/.test(body) && !/It takes about/.test(body)) found[code] = 'minutes';
  }
  assert.deepEqual({ ...found, staff_holiday_greeting: 600 }, GOOD_FOR);   // a greeting names no minutes: it is good for its day
});
