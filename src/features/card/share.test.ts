import { test } from 'node:test';
import assert from 'node:assert/strict';
import { share } from './share.ts';

const cats = (n: number) => Array.from({ length: n }, (_, i) => ({ category: `Kind ${i}`, cents: 100 * (n - i), previous_cents: 10 }));
test('the ring keeps every cent and never needs a seventh colour', () => {
  for (const n of [0, 1, 5, 6, 9]) {
    const p = share(cats(n));
    assert.equal(p.reduce((a, x) => a + x.cents, 0), cats(n).reduce((a, x) => a + x.cents, 0));
    assert.ok(p.length <= 6);
    assert.equal(new Set(p.map((x) => x.colour)).size, p.length);
  }
  assert.equal(share(cats(9)).at(-1)!.name, 'Everything else');
  assert.equal(share(cats(6)).at(-1)!.name, 'Kind 5');
});
