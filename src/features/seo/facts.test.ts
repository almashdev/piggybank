import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DATA } from '../site/figures.fixture.ts';
import { placeSections, routesSection } from './facts.ts';

const bases = { spend: Array.from({ length: 70 }, (_, i) => ({ path: `/spend/c${i}`, label: `C${i}` })), compare: [{ path: '/compare/coins/usdc-vs-usdt', label: 'USDC or USDT' }] };
const links = (s: ReturnType<typeof placeSections>, id: string) => s.find((x) => x.id === id)?.links?.map((l) => l.href) ?? [];
test('a place page links every spend and comparison page for that place, with no cut', () => {
  const s = placeSections(DATA, bases, { slug: 'canada', name: 'Canada', country: 'CA' });
  assert.equal(links(s, 'coins').length, 70);
  assert.deepEqual(links(s, 'compare'), ['/compare/coins/usdc-vs-usdt/in/canada']);
  assert.ok(links(s, 'majors').includes('/crypto/bitcoin/in/canada') && links(s, 'majors').includes('/crypto'));
});
test('the post sentence follows the posting list, and no figures means no card section', () => {
  const text = (country: string) => placeSections(DATA, bases, { slug: 'x', name: 'X', country })[0]!.paras!.join(' ');
  assert.match(text('CA'), /We post the physical card to Canada\. The first one is free, and a replacement is \$15\./);
  assert.match(text('US'), /physical card to the United States\./);
  assert.match(text('PT'), /not posted to Portugal today/);
  assert.equal(placeSections(null, bases, { slug: 'x', name: 'X', country: 'CA' }).some((x) => x.id === 'card'), false);
});
test('the route table holds the open routes of the coin and network asked, and nothing when none is open', () => {
  assert.deepEqual(routesSection(DATA, ['USDT'], ['trc20'])!.table!.rows, [['USDT on TRON (TRC20)', '10 USDT', 'about 2 minutes', '20']]);
  assert.equal(routesSection(DATA, ['USDT'], ['erc20']), null);
  assert.equal(routesSection(DATA, ['BTC']), null);
  assert.equal(routesSection(null, ['USDT']), null);
});
test('the two pages of one listed card have different link text', () => {
  const s = placeSections(DATA, { spend: [], compare: [{ path: '/alternatives/acme', label: 'Acme' }, { path: '/compare/acme-vs-piggybank', label: 'Acme' }] }, { slug: 'canada', name: 'Canada', country: 'CA' });
  assert.deepEqual(s.find((x) => x.id === 'compare')!.links!.map((l) => l.label), ['Alternatives to Acme in Canada', 'Acme and PiggyBank in Canada']);
});
