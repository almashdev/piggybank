import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkRedirects, retiredPath } from '@almash/kit/src/seo/removed-pages.ts';
import { fileResponse, indexTotal } from '@almash/kit/src/seo/page-files.ts';
import { coinBySlug, parseCrypto } from './crypto.ts';
import { compareBases, parseCompare, parseMods } from './grid.ts';
import { gridParts } from './parts.ts';
import { inGrid, isRestrictedSlug, placeBySlug, worldRows } from './places.ts';
import { coinMoved, retiredSlug } from './retired.ts';

// REQ-071 / platform REQ-101: a place the grid cut answers one permanent redirect to its nearest served place, never a chain.
const rows = worldRows();
const ok = new Set(rows.filter((r) => inGrid(r)).map((r) => r.slug));

test('a foreign city goes to its country and a small Canadian place goes to a served place', () => {
  assert.equal(retiredSlug('france-new-aquitaine-blaye'), 'france');
  const cut = rows.find((r) => r.country === 'CA' && r.feature === 'neighbourhood' && !inGrid(r))!;
  assert.ok(ok.has(retiredSlug(cut.slug)!));
});

test('served and unknown slugs are untouched and no redirect is a chain', () => {
  for (const s of ['canada', 'canada-ontario', 'canada-ontario-toronto', 'france', 'not-a-place-at-all']) assert.equal(retiredSlug(s), null, s);
  const map: Record<string, string> = {};
  for (const r of rows.filter((x) => !inGrid(x)).slice(0, 3000)) { const p = `/crypto/bitcoin/in/${r.slug}`; const to = retiredPath(p, retiredSlug); if (to) map[p] = to; }
  assert.ok(Object.keys(map).length > 1000);
  assert.deepEqual(checkRedirects(map, (t) => ok.has(t.split('/').pop()!)), []);
});

test('a coin address that moved goes straight to the page that is served', () => {
  assert.equal(coinMoved('bitcoin', ['in', 'canada']), null); assert.equal(coinMoved('no-such-coin', []), null); assert.equal(coinMoved('bitcoin', ['nope']), null);
  assert.equal(coinMoved('bitcoin', ['shop-online', 'in', 'france-new-aquitaine-blaye']), '/crypto/bitcoin/shop-online/in/france');
});

// REQ-112: every page that answers is in one sitemap file, and every address in a file is a page
test('the sitemap files name every page once, each address answers, no place without the card is in one, and the site stays under 5 billion', async () => {
  const pairs = ['trc20', 'erc20', 'bep20', 'solana', 'arbitrum', 'polygon', 'ton'].map((network) => ({ coin: 'usdt', network })), coins = ['usdt', 'usdc', 'btc', 'eth', 'sol', 'trx', 'bnb', 'ltc', 'dai', 'ton'];
  const cut = new Set(['cuba', 'iran', 'north-korea', 'syria', 'ukraine-crimea']), spend = [...coins.map((c) => `/spend/${c}`), ...pairs.map((p) => `/spend/${p.coin}/${p.network}`)];
  const parts = gridParts({ spend, compare: ['/compare/other-card-vs-piggybank', '/alternatives/other-card', ...compareBases(coins, pairs)] }, cut);
  const answers = (u: string): boolean => {
    const seg = u.slice(1).split('/'), [k, a, b] = seg; let place: string | null, ok: boolean;
    if (k === 'in') { place = a!; ok = !b; } else if (k === 'crypto') { const m = parseCrypto(seg.slice(2)); ok = !!m && !!coinBySlug(a!); place = m?.place ?? null; }
    else { const c = k === 'compare' ? parseCompare(seg.slice(1)) : null, m = parseMods(c ? c.rest : seg.slice(k === 'spend' && spend.includes(`/spend/${a}/${b}`) ? 3 : 2), { cats: k === 'spend' }); ok = !!m; place = m?.place ?? null; }
    const row = place ? placeBySlug(place) : null; return ok && (!place || (!!row && !isRestrictedSlug(place, cut)));
  };
  let total = 0;
  for (const p of parts) {
    total += p.count; const seen = new Set<string>(), step = Math.max(1, Math.floor(p.count / 997));
    for (let i = 0; i < p.count; i += step) { const u = p.url(i)!; assert.ok(answers(u), `${p.name}: ${u}`); assert.ok(!seen.has(u), u); seen.add(u); }
    const last = await fileResponse('https://example.test', parts, `${p.name}-${Math.ceil(p.count / 50_000)}.xml`); assert.equal(last.status, 200, p.name); assert.ok((await last.text()).includes(`<loc>https://example.test${p.url(p.count - 1)}</loc>`), p.name);
  }
  assert.ok(total > 4e9 && total < 5e9, String(total)); assert.equal(indexTotal(parts), 2);
  assert.equal(gridParts({ spend: [], compare: [] }, cut).map((p) => p.name).join(), 'crypto,places,crypto-near'); // no coin is switched on
});
