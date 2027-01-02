// REQ-086: every page of the grids is told to Bing once, in the order of the sitemaps, and no page is skipped between two days.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PagePart } from '@almash/kit/src/seo/page-files.ts';
import { nextOffer, type OfferPlace } from './offer.ts';
import { gridParts, PART_NAMES } from './parts.ts';

const part = (name: string, count: number, gap = -1): PagePart => ({ name, count, url: (i) => (i === gap ? null : `/${name}/${i}`) });
test('day after day reaches every page once, in order, then ends', () => {
  const parts = [part('crypto', 5, 2), part('places', 1), part('spend-near', 7)], seen: string[] = [];
  let at: OfferPlace = { part: null, pos: 0 }, end = false;
  for (let day = 0; day < 20 && !end; day++) { const r = nextOffer(parts, at, 3); assert.ok(r.paths.length <= 3); seen.push(...r.paths); at = r.to; end = r.end; }
  assert.ok(end); assert.deepEqual(seen, [0, 1, 3, 4].map((i) => `/crypto/${i}`).concat('/places/0', [0, 1, 2, 3, 4, 5, 6].map((i) => `/spend-near/${i}`)));
});
test('a part that is gone gives its turn to the next, from its start', () => {
  const r = nextOffer([part('crypto', 5), part('places', 2), part('crypto-near', 4)], { part: 'spend', pos: 9 }, 2);
  assert.deepEqual([r.paths, r.to], [['/crypto-near/0', '/crypto-near/1'], { part: 'crypto-near', pos: 2 }]);
  assert.deepEqual(nextOffer([], { part: null, pos: 0 }, 5), { paths: [], to: { part: null, pos: 0 }, end: true });
});
test('the names are the parts of the sitemaps, in their order, and a day of the real list is quick', () => {
  const parts = gridParts({ spend: ['/spend/usdt'], compare: ['/compare/coins/btc-vs-eth'] }, new Set());
  assert.deepEqual(parts.map((p) => p.name), [...PART_NAMES]);
  const r = nextOffer(parts, { part: 'crypto', pos: 100 }, 10_000); assert.equal(new Set(r.paths).size, 10_000); assert.ok(r.paths.every((p) => p.startsWith('/')));
});
