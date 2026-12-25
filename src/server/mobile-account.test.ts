import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ACT_OPS, ISSUER_OPS, MONTH, prims, referralStart, statementName } from './mobile-account-lib.ts';

test('the app may run exactly the card actions the site form allows', () => {
  const src = readFileSync(new URL('./actions/card.ts', import.meta.url), 'utf8');
  const block = /const OPS = new Set\(\[([\s\S]*?)\]\);/.exec(src)?.[1] ?? '';
  const site = [...block.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]!).sort();
  assert.deepEqual([...ACT_OPS].sort(), site);
});
test('an action that changes the card tells the issuer at once, from the site and from the app', () => {
  assert.ok(ISSUER_OPS.size > 5); assert.deepEqual([...ISSUER_OPS].filter((o) => !ACT_OPS.has(o)), []);
  for (const f of ['./actions/card.ts', './mobile-account.ts']) assert.match(readFileSync(new URL(f, import.meta.url), 'utf8'), /if \(ISSUER_OPS\.has\(op\)\) await pushIssuer\(\)/, f);
});
test('only flat values with plain names are passed on', () => {
  assert.deepEqual(prims({ card: 'abc', n: 5, on: true, 'bad key': 1, nested: { a: 1 }, list: [1], big: 'x'.repeat(4001), nan: Number.NaN, A: 1 }), { card: 'abc', n: 5, on: true });
  assert.deepEqual(prims(null), {});
  assert.deepEqual(prims([1]), {});
});
test('a statement month is YYYY-MM and names its file', () => {
  assert.ok(MONTH.test('2026-12'));
  assert.ok(!MONTH.test('2026-13'));
  assert.ok(!MONTH.test('2026-1'));
  assert.equal(statementName('2026-12', 'pdf'), 'piggybank-2026-12.pdf');
});
test('an account without a referral code gets no link, never one that says null', () => {
  assert.equal(referralStart(null), null);
  assert.equal(referralStart(''), null);
  assert.equal(referralStart('AB12CD'), 'ref_AB12CD');
  const src = readFileSync(new URL('./mobile-account.ts', import.meta.url), 'utf8');
  assert.match(src, /referralStart\(d\.code\)/);
  assert.doesNotMatch(src, /`ref_\$\{/);
});
