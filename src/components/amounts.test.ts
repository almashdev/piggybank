import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pointed } from '../../apps/piggybank-native/src/shared/sums.ts';

test('a form takes an amount from a phone with only a comma key, on every page', () => {
  assert.match(readFileSync('src/app/layout.tsx', 'utf8'), /<Amounts \/>/);
  const pattern = /^[0-9]+(\.[0-9]{1,2})?$/;   // what the money fields ask for
  for (const t of ['12,50', '$1,250', '1,250.50', ',5']) assert.match(pointed(t), pattern, t);
  assert.match(readFileSync('src/features/card/staff.tsx', 'utf8'), /name="usd" data-amount=""/, 'a field that takes money off needs a minus key');
});
