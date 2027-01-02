import { test } from 'node:test';
import assert from 'node:assert/strict';
import { postalProblem, regionOf, townsLike, type Towns } from './address-help.ts';
import { addressFrom } from './address.ts';

const t: Towns = { regions: ['Ontario', 'Quebec'], cities: [['Toronto', 'Ontario'], ['Montr\u00e9al', 'Quebec'], ['Springfield', 'Ontario'], ['Springfield', 'Quebec'], ['Torrance', 'Ontario']] };
test('towns are offered from two letters on, without accents, and not once the name is written', () => {
  assert.deepEqual(townsLike(t, 't'), []);
  assert.deepEqual(townsLike(t, 'tor').map(([c]) => c), ['Toronto', 'Torrance']);
  assert.deepEqual(townsLike(t, 'montreal').map(([c]) => c), ['Montr\u00e9al']);
  assert.deepEqual(townsLike(t, 'Toronto'), []);
  assert.deepEqual(townsLike(null, 'tor'), []);
});
test('the region follows only a town that is in one region', () => {
  assert.equal(regionOf(t, 'montreal'), 'Quebec'); assert.equal(regionOf(t, 'Springfield'), null); assert.equal(regionOf(t, ''), null);
});
test('each country writes its postal code its own way, and some have none', () => {
  for (const [c, ok, bad] of [['CA', 'm5v 2t6', '12345'], ['NL', '1234 ab', '1234'], ['PT', '1234-567', '1234'], ['JP', '1234567', '12345'], ['BR', '12345-678', '1234'], ['IE', 'D02 X285', '12345'], ['SG', '123456', '1234']] as const) {
    assert.equal(postalProblem(c, ok), null, c); assert.match(postalProblem(c, bad) ?? '', /it looks like/, c);
  }
  assert.equal(postalProblem('CA', ''), null, 'an empty box is told by the form');
  const at = (country: string) => addressFrom({ name: 'Test Person', line1: '1 Example St', city: 'X', postal: '', country });
  assert.ok('name' in at('AE')); assert.ok('name' in at('HK')); assert.ok('error' in at('CA'));
});
