import { test } from 'node:test';
import assert from 'node:assert/strict';
import { negativeHits } from '@almash/kit/src/seo/copy-lint.ts';
import { CATEGORIES, USES } from './dims.ts';
import { SPEND_VARIANTS, USE_VARIANTS, compareBases, modPath, parseCompare, parseMods, takesKinds } from './grid.ts';
import { anyPlace, childrenOf, countries, inGrid, isRestricted, isRestrictedSlug, gridPlaces, nearby, placeBySlug, placeCtx, placeTwin } from './places.ts';
import { FORBIDDEN, compareText, gridBlocks, gridFaq, unsafe, variantH1, variantTitle, type Ctx } from './text.ts';

const ctxOf = (cat: number | null, use: number | null, place: string | null): Ctx => ({ cat: cat === null ? null : CATEGORIES[cat]!, use: use === null ? null : USES[use]!, place: place ? placeCtx(placeBySlug(place)!) : null });
const SUBJECTS = [{ phrase: 'spending USDT', short: 'USDT', title: 'Spend USDT with a card' }, { phrase: 'spending USDC on Arbitrum One', short: 'USDC on Arbitrum One', title: 'Spend USDC on Arbitrum One by card' }, { phrase: 'choosing between Example Card and the PiggyBank card', short: 'Example Card vs PiggyBank', title: 'Example Card vs PiggyBank card' }];
const PLACES = ['canada', 'canada-ontario-toronto', 'canada-ontario', 'canada-alberta-calgary', 'japan', 'bonaire-saint-eustatius-and-saba'];

test('the grammar reads each modifier once, in order, and refuses the rest', () => {
  assert.deepEqual(parseMods([]), { cat: null, use: null, place: null });
  assert.deepEqual(parseMods(['at', 'groceries', 'for', 'travel', 'in', 'canada']), { cat: 'groceries', use: 'travel', place: 'canada' });
  for (const bad of [['for', 'travel', 'at', 'groceries'], ['in', 'canada', 'for', 'travel'], ['at', 'nope'], ['for'], ['in'], ['at', 'groceries', 'at', 'groceries'], ['x']]) assert.equal(parseMods(bad), null, bad.join('/'));
  assert.equal(parseMods(['at', 'groceries'], { cats: false }), null);
  assert.equal(modPath({ cat: 'groceries', use: null, place: 'canada' }), '/at/groceries/in/canada');
});
test('coin and network comparisons: pairs in one order only', () => {
  assert.equal(parseCompare(['coins', 'btc-vs-usdt'])?.kind, 'coins');
  assert.equal(parseCompare(['coins', 'usdt-vs-btc']), null);
  assert.deepEqual(parseCompare(['coins', 'btc-vs-usdt', 'for', 'travel'])?.rest, ['for', 'travel']);
  assert.equal(parseCompare(['networks', 'usdt', 'erc20-vs-trc20'])?.coin, 'usdt');
  assert.equal(parseCompare(['networks', 'erc20-vs-trc20']), null);
  assert.deepEqual(compareBases(['usdt', 'btc'], [{ coin: 'usdt', network: 'trc20' }, { coin: 'usdt', network: 'erc20' }, { coin: 'btc', network: 'bitcoin' }]), ['/compare/coins/btc-vs-usdt', '/compare/networks/usdt/erc20-vs-trc20']);
});
test('the variants of a base page: each once, the page itself first, and each parses back', () => {
  for (const [v, cats, n] of [[SPEND_VARIANTS, true, 126], [USE_VARIANTS, false, 6]] as const) { assert.equal(v.length, n); assert.equal(new Set(v).size, n); assert.equal(v[0], ''); for (const x of v) assert.ok(parseMods(x.split('/').slice(1), { cats }), x); }
});
test('places: every place of the world set is found, served, and described as offered worldwide', () => {
  const all = gridPlaces(); assert.equal(all.length, 3250); assert.ok(all.every((p) => !placeTwin(p.slug)) && all[0]!.population! >= all[1]!.population!); assert.equal(placeBySlug('tokyo'), null);
  assert.ok(placeBySlug('canada') && placeBySlug('canada-ontario-toronto') && placeBySlug('canada-alberta-calgary') && placeBySlug('canada-alberta-abbottsfield') === null);
  assert.equal(placeBySlug('atlantis'), null); assert.equal(placeBySlug('../etc/passwd'), null);
  const t = placeBySlug('canada-ontario-toronto')!; assert.ok(nearby(t, 6).length > 0); assert.ok(childrenOf(placeBySlug('canada')!, 30).length > 0);
  assert.equal(placeCtx(t).label, 'Toronto, Ontario');
});
test('variant text: no forbidden claim, no acceptance claim, no filler, no long dash, no unfilled slot, nothing stated about a place beyond worldwide', () => {
  let n = 0; const titles = new Map<string, string>();
  for (const sub of SUBJECTS) for (const cat of [null, ...CATEGORIES.keys()]) for (const use of [null, ...USES.keys()]) for (const pl of [null, ...PLACES]) {
    if (cat === null && use === null && pl === null) continue;
    const c = ctxOf(cat, use, pl), blocks = gridBlocks(sub, `/spend/${sub.short}`, c), faq = gridFaq(sub, c);
    const all = [...blocks.flatMap((b) => [b.heading, ...b.paragraphs]), ...faq.flatMap((q) => [q.question, q.answer])].join(' ');
    assert.ok(!unsafe(blocks, faq) && !FORBIDDEN.test(all), all.slice(0, 200)); assert.deepEqual(negativeHits(all).map((h) => h.phrase), []);
    assert.ok(!/undefined|null|NaN|\{\w+\}|\[object|\$\s| {2}/.test(all), all.slice(0, 200)); assert.ok(!new RegExp('[\\u2014\\u2013]').test(all));
    if (pl) assert.ok(/offered worldwide/.test(all), 'place says offered worldwide');
    assert.ok(blocks.length === [cat, use, pl].filter((x) => x !== null).length);
    const t = variantTitle(sub, c), key = `${sub.short}|${cat}|${use}|${pl}`; assert.ok(t.length >= 20 && (t.length <= 60 || (pl !== null && placeCtx(placeBySlug(pl)!).names.some((n) => t.endsWith(n)))), t); assert.ok((cat !== null && sub.short.includes(' vs ')) || !titles.has(t), // a card comparison has no kinds of spending
       `${t} twice: ${key} and ${titles.get(t)}`); titles.set(t, key); assert.ok(variantH1('X', c).length > 1); n++;
  }
  assert.ok(n > 1000);
});
test('no sentence says a merchant, a category or a place takes the card, or states a rule for a place', () => {
  for (const cat of CATEGORIES.keys()) { const t = gridBlocks(SUBJECTS[0]!, '/p', ctxOf(cat, 0, 'canada')).flatMap((b) => b.paragraphs).join(' '); assert.ok(!/\b(you can use the card|the card works|accepted (at|in)|available in [A-Z])/i.test(t), t.slice(0, 160)); }
});
test('comparison pages of coins and networks: table, no promise, no forbidden claim', () => {
  const f = (v: string) => ({ label: 'Top-up fee', value: v, source: 'Test schedule', as_of: '2026-11-01' });
  for (const kind of ['coins', 'networks'] as const) for (const c of [{ use: null, place: null }, { use: USES[0]!, place: placeCtx(placeBySlug('canada')!) }]) {
    const r = compareText(kind, { name: 'AAA', facts: [f('1')], extra: ['X'] }, { name: 'BBB', facts: [{ ...f('2'), label: 'Daily limit' }], extra: [] }, c, 'USDT');
    const t = [...r.blocks.flatMap((b) => b.paragraphs), ...r.faq.map((q) => q.answer), ...r.rows.flat()].join(' ');
    assert.ok(r.rows.length === 3 && r.rows.some((x) => x.includes('not on file'))); assert.ok(!FORBIDDEN.test(t) && !unsafe(r.blocks, r.faq)); assert.ok(r.title.length >= 20 && r.title.length <= 60, r.title); assert.ok(!new RegExp('[\\u2014\\u2013]').test(t + r.h1));
  }
});
test('places where the card is not offered: the place, everything inside it, and nothing else', () => {
  const set = new Set(['cuba', 'ukraine-crimea', 'ukraine-donetsk']);
  assert.ok(isRestrictedSlug('cuba', set) && isRestrictedSlug('ukraine-crimea', set) && !isRestrictedSlug('ukraine', set) && !isRestrictedSlug('france', set) && !isRestrictedSlug(null, set));
  const crimea = anyPlace('ukraine-crimea')!; assert.ok(isRestricted({ ...crimea, slug: 'a-town', feature: 'city' }, set));
  const has = (l: ReturnType<typeof gridPlaces>, s: string) => l.some((p) => p.slug === s); assert.ok(!has(gridPlaces(set), 'cuba') && has(gridPlaces(), 'cuba') && has(gridPlaces(set), 'ukraine'));
  assert.ok(!countries(set).some((c) => c.slug === 'cuba'));
  const ua = placeCtx(placeBySlug('ukraine')!, set); assert.equal(ua.except, 'Crimea and Donetsk');
  const t = [...gridBlocks(SUBJECTS[0]!, '/p', { cat: null, use: null, place: ua }).flatMap((b) => b.paragraphs), ...gridFaq(SUBJECTS[0]!, { cat: null, use: null, place: ua }).map((q) => q.answer)];
  assert.equal(t.filter((x) => /except Crimea and Donetsk/.test(x)).length, 2);
});
test('an accented name sorts with its letter', () => { const names = countries().map((c) => c.name); assert.notEqual(names[names.length - 1]!.charCodeAt(0) > 127, true); });
test('a list of places inside a place links only pages that exist', () => { for (const s of ['france', 'canada', 'ukraine']) for (const c of childrenOf(placeBySlug(s)!, 30)) assert.ok(inGrid(c), c.slug); });
test('headings read as a person would write them', () => {
  assert.equal(variantH1('Spend USDT', ctxOf(null, 3, null)), 'Spend USDT for ATM withdrawals');
  assert.equal(variantH1('Spend USDT with the card', ctxOf(4, null, null)), 'Spend USDT with the card to pay for software and cloud subscriptions');
  assert.ok(!/aTM/.test(variantTitle(SUBJECTS[0]!, ctxOf(null, 3, null))));
});
test('only a page that reads a kind of spending links one', () => {
  for (const f of ['spend_coin', 'spend_pair']) assert.equal(takesKinds(f), true);
  for (const f of ['compare', 'alternatives', 'topup']) assert.equal(takesKinds(f), false);
  assert.equal(parseMods(['at', 'groceries'], { cats: false }), null);
});
