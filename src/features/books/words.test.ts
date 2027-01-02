import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { partsHint, partsLeft, restFor, secondAdminRule } from './words.ts';

const p = (...a: string[]) => a.map((amount) => ({ amount })), say = (c: number) => (c / 100).toFixed(2);
test('a split says what is not placed yet, to the cent', () => {
  assert.equal(partsLeft('100.00', p('33.33', '33.33', '33.34')), 0);
  assert.equal(partsLeft('100.00', p('33.33', '33.33', '33.33')), 1);
  assert.equal(partsLeft('100', p('60', '50')), -1000);
  assert.equal(partsLeft('100', p('', '60')), 4000);
  for (const [t, a] of [['', p('1', '2')], ['10.999', p('1', '2')], ['100', p('ten', '2')]] as const) assert.equal(partsLeft(t, a), null);
});
test('the empty last part shows what it takes', () => {
  assert.equal(restFor(1, '1,250.50', p('1,000', '')), '250.50');
  assert.equal(restFor(0, '100', p('', '60')), '', 'only the last one takes the rest');
  assert.equal(restFor(1, '100', p('100', '')), '', 'nothing is left'); assert.equal(restFor(1, '100', p('120', '')), ''); assert.equal(restFor(0, '100', p('')), '', 'one part is no split');
});
test('the line under the parts says exactly what is wrong', () => {
  assert.equal(partsHint('100', p('60', '50'), say), 'The parts are 10.00 more than the payment.');
  assert.equal(partsHint('100', p('110', ''), say), 'The parts are 10.00 more than the payment.');
  assert.equal(partsHint('100', p('60', ''), say), 'The last part takes the rest: 40.00.');
  assert.match(partsHint('100', p('100', ''), say), /^Nothing is left for the last part/);
  assert.match(partsHint('100', p('60', '30'), say), /^10\.00 is not placed yet/);
  assert.equal(partsHint('100', p('60', '40'), say), 'The parts add up.');
  assert.match(partsHint('', p('1', '2'), say), /amount of the payment first/); assert.match(partsHint('1x', p('1', '2'), say), /Use numbers/);
});
test('the rule for a second Admin names the 24 hours and the missing rate, and the app has the same words', () => {
  assert.match(secondAdminRule(250), /\$250 alone in 24 hours.*no rate/);
  const part = (f: string) => { const s = readFileSync(f, 'utf8'), i = s.indexOf('/** What the parts leave'); return s.slice(i, s.indexOf('\n', s.indexOf('export const secondAdminRule'))); };
  assert.equal(part('apps/piggybank-native/src/admin-form.ts'), part('src/features/books/words.ts'));
});
