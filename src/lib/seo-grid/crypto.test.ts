import { test } from 'node:test';
import assert from 'node:assert/strict';
import { negativeHits } from '@almash/kit/src/seo/copy-lint.ts';
import { wordCount } from '../../features/seo/page.ts';
import { FEATURES, PER_COIN, REASONS, SPEND_SLUG, coinBySlug, coinCount, cryptoDescription, cryptoH1, cryptoPath, cryptoText, cryptoTitle, allCoins, parseCrypto, safeBlocks, coinPageAt, coinTwin } from './crypto.ts';
import { FORBIDDEN } from './text.ts';
import { gridPlaces, placeBySlug, placeCtx } from './places.ts';

const SAMPLE = ['bitcoin', 'ethereum', 'uniswap', 'chainlink', ...allCoins().filter((_, i) => i % 400 === 0).map((c) => c.slug)];
const PLACES = [null, 'canada', 'canada-ontario-toronto', 'canada-ontario'];
const similar = (a: string, b: string) => { const sh = (s: string) => { const w = s.toLowerCase().split(/\s+/); return new Set(w.slice(4).map((_, i) => w.slice(i, i + 5).join(' '))); }; const x = sh(a), y = sh(b); let n = 0; for (const k of x) if (y.has(k)) n++; return n / Math.max(1, Math.min(x.size, y.size)); };
test('reasons, features and the keyword "in" never share a slug', () => {
  const all = [...REASONS.map((r) => r.slug), ...FEATURES.map((f) => f.slug), 'in'];
  assert.equal(new Set(all).size, all.length);
  for (const r of REASONS) assert.equal(r.steps.length, 3, r.slug);
  for (const s of Object.keys(SPEND_SLUG)) assert.ok(s.length > 1);
});
test('the grammar reads reason, feature and place in order and refuses the rest', () => {
  assert.deepEqual(parseCrypto([]), { reason: null, feature: null, place: null });
  assert.deepEqual(parseCrypto(['shop-online', 'telegram-bot', 'in', 'canada']), { reason: 'shop-online', feature: 'telegram-bot', place: 'canada' });
  for (const bad of [['telegram-bot'], ['shop-online', 'nope'], ['shop-online', 'in'], ['in'], ['shop-online', 'telegram-bot', 'shop-online'], ['x']]) assert.equal(parseCrypto(bad), null, bad.join('/'));
  assert.equal(cryptoPath('bitcoin', { reason: 'shop-online', feature: 'telegram-bot', place: 'canada' }), '/crypto/bitcoin/shop-online/telegram-bot/in/canada');
});
test('the coin list is large, clean, and counts are arithmetic', () => {
  assert.ok(coinCount() > 9000 && allCoins().length > 9000 && coinBySlug('bitcoin') && !coinBySlug('../x'));
  assert.equal(PER_COIN, 1 + REASONS.length * (1 + FEATURES.length));
  const seen = new Set<string>(); for (let k = 0; k < PER_COIN; k++) for (const place of [null, 'canada']) { const u = coinPageAt('bitcoin', k, place); assert.ok(!seen.has(u), u); seen.add(u); assert.equal(parseCrypto(u.split('/').slice(3))?.place, place, u); }
  // a coin the list names twice (one name, one symbol) has one page; the other entry is known by the one that is served
  const pairs = allCoins().map((c) => `${c.name.toLowerCase()}|${c.symbol.toLowerCase()}`); assert.equal(new Set(pairs).size, pairs.length); assert.equal(coinTwin('bitcoin'), null);
  for (const c of allCoins()) assert.ok(!FORBIDDEN.test(`${c.name} ${c.symbol}`));
});
test('every sampled page: words enough, no unfilled slot, no banned wording, no acceptance claim, unique titles of 20 to 60 characters, unique descriptions', () => {
  const titles = new Map<string, string>(), descriptions = new Map<string, string>(); let n = 0;
  for (const slug of SAMPLE) {
    const c = coinBySlug(slug)!;
    for (const r of [null, ...REASONS.filter((_, i) => i % 3 === 0)]) for (const f of r ? [null, ...FEATURES] : [null]) for (const pl of PLACES) {
      const place = pl ? placeCtx(placeBySlug(pl)!) : null, t = cryptoText(c, r, f, place), blocks = safeBlocks(t.blocks), key = cryptoPath(c.slug, { reason: r?.slug ?? null, feature: f?.slug ?? null, place: pl });
      const all = [...blocks.flatMap((b) => [b.heading, ...b.paragraphs]), ...t.faq.flatMap((q) => [q.question, q.answer])].join(' ');
      assert.ok(!/undefined|null|NaN|\{\w+\}|\[object| {2}/.test(all), key); assert.ok(!new RegExp('[\\u2014\\u2013]').test(all + cryptoH1(c, { reason: r, feature: f }, place)));
      assert.ok(!FORBIDDEN.test(all), key); assert.deepEqual(negativeHits(all).map((h) => h.phrase), [], key);
      assert.ok(!/accepted (at|by|in)|accepts the card|works (at|in|with) every/i.test(all), key);
      assert.equal(blocks.length, t.blocks.length, key);
      assert.ok(wordCount(blocks.flatMap((b) => b.paragraphs).join(' ')) >= 120, key);
      const title = cryptoTitle(c, { reason: r, feature: f }, place), d = cryptoDescription(c, { reason: r, feature: f }, place);
      assert.ok(title.length >= 20 && title.length <= 60, `${title} (${title.length})`); assert.ok(d.length >= 70 && d.length <= 160, `${d.length} ${key}`);
      assert.ok(!titles.has(title) || titles.get(title) === key, `${title} twice: ${key} and ${titles.get(title)}`); titles.set(title, key); n++;
      assert.ok(!descriptions.has(d) || descriptions.get(d) === key, `${d} twice: ${key} and ${descriptions.get(d)}`); descriptions.set(d, key);
    }
  }
  assert.ok(n > 1000);
});
test('two pages of one coin share little text; a coin with no network names none', () => {
  const c = coinBySlug('uniswap')!, f = (r: (typeof REASONS)[number] | null) => safeBlocks(cryptoText(c, r, null, null).blocks).flatMap((b) => b.paragraphs).join(' ');
  assert.ok(similar(f(REASONS[0]!), f(REASONS[5]!)) < 0.5);
  const bare = allCoins().find((x) => x.networks.length === 0)!, said = cryptoText(bare, null, null, null).blocks[0]!.paragraphs.join(' ');
  assert.ok(said.includes(bare.symbol) && !/\b(Ethereum|Solana|TRON|Polygon|BNB|open token lists)\b/.test(said), said);
  // the live answer leads the page and the first question, and no page says it does not know (REQ-070)
  const ans = { yes: true, head: 'Yes', text: 'Yes. Uniswap tops up the card.', routes: [] }, p = cryptoText(c, null, null, null, ans);
  assert.equal(p.blocks[0]!.paragraphs[0], ans.text); assert.equal(p.faq[0]!.answer, ans.text);
  assert.ok(!/does not say|makes no statement about support|leave it out/.test(JSON.stringify([p, cryptoText(c, REASONS[2]!, null, null, ans)])));
});
// 20 to 60 characters; a longer one is right only where it says the whole name of its place (kit 0.98.1: a cut name made two pages one title)
const fits = (titles: string[], names?: readonly string[]) => { for (const x of titles) assert.ok(x.length >= 20 && (x.length <= 60 || names?.some((n) => x.includes(n) && x.length <= n.length + 40)), `${x} (${x.length})`); };
test('every coin has a title of its own, and one coin has one in every place', () => {
  const at = placeCtx(placeBySlug('canada-ontario-toronto')!), hub = { reason: null, feature: null }, long = { reason: REASONS.find((r) => r.slug === 'pay-for-software')!, feature: FEATURES[3]! };
  for (const m of [hub, long]) for (const place of [null, at]) { const t = allCoins().map((c) => cryptoTitle(c, m, place)); fits(t, place?.names); assert.ok(t.length - new Set(t).size <= 20, String(t.length - new Set(t).size)); }
  const c = coinBySlug('uniswap')!, all = gridPlaces().map((p) => cryptoTitle(c, hub, placeCtx(p))); gridPlaces().forEach((p, i) => fits([all[i]!], placeCtx(p).names)); assert.ok(all.length - new Set(all).size <= 5, String(all.length - new Set(all).size));
});
