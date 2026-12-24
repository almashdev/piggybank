import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { barOf, placeOf, PLACES } from './nav.ts';

test('every place in the menu is a page', () => {
  for (const p of PLACES.flatMap((g) => g.items)) assert.ok(existsSync(new URL(`../../app${p.href}/page.tsx`, import.meta.url)), p.href);
});
test('a page inside a place lights up that place', () => {
  assert.equal(placeOf('/account'), '/account');
  assert.equal(placeOf('/account/cards/physical'), '/account/cards');
  assert.equal(barOf('/account/transactions/abc'), '/account/transactions');
  assert.equal(barOf('/account/spending'), '/account/transactions');
  assert.equal(barOf('/account/tier'), '/account/more');
  assert.equal(barOf('/account/more'), '/account/more');
});
