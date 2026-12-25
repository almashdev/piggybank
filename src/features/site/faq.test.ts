import { test } from 'node:test';
import assert from 'node:assert/strict';
import { faqAll, faqGroups, faqHome, placeNames, shipsTo } from './faq.ts';
import { DATA } from './figures.fixture.ts';

test('the questions carry the live figures and every one is asked once', () => {
  const all = faqAll({ ...DATA, fee_bps: 350, restricted: ['cuba', 'ukraine-crimea', 'ukraine-sevastopol-city'] });
  assert.ok(all.length >= 20); assert.equal(new Set(all.map((x) => x.question)).size, all.length);
  assert.match(all.find((x) => x.question === 'What does it cost?')!.answer, /^3\.5% when you top up.*\$1,036\.27/);
  assert.match(all.find((x) => /countries/.test(x.question))!.answer, /with these exceptions: Cuba, Crimea and Sevastopol\./);
  assert.ok(all.every((x) => x.answer.length > 30 && !/undefined|NaN|\{/.test(x.answer)));
  assert.equal(faqHome(DATA).length, 5);
});
test('with no figures the general answers stand', () => { assert.equal(faqGroups(null).length, 1); assert.ok(faqHome(null).length >= 2); });
test('places and countries read as names', () => { assert.equal(placeNames(['north-korea', 'ukraine-donetsk']), 'North Korea and Donetsk'); assert.deepEqual(shipsTo('US,xx,CA'), ['United States', 'Canada']); });
