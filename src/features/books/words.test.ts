import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leftToPlace } from './words.ts';

const p = (...a: string[]) => a.map((amount) => ({ amount }));
test('a split says what is not placed yet, to the cent', () => {
  assert.equal(leftToPlace('100.00', p('33.33', '33.33', '33.34')), 0);
  assert.equal(leftToPlace('100.00', p('33.33', '33.33', '33.33')), 1);
  assert.equal(leftToPlace('100', p('60', '50')), -1000);
  assert.equal(leftToPlace('1,250.50', p('1,000', '')), 0, 'an empty last part takes the rest');
  assert.equal(leftToPlace('100', p('', '60')), 4000, 'only the last one does');
  assert.equal(leftToPlace('', p('1', '2')), null);
  assert.equal(leftToPlace('10.999', p('1', '2')), null);
  assert.equal(leftToPlace('100', p('ten', '2')), null);
});
