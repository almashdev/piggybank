import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPage, FORBIDDEN, pausedNote, wordCount, type Fact, type SeoRow } from './page.ts';
import { checkMeta } from '@almash/kit/src/seo/meta.ts';

// Fixture facts only: made-up values to exercise the builder. Real values come from the issuer schedule in Admin.
const facts = (subject: string, tag: string): Fact[] => ['Minimum top-up', 'Top-up fee', 'Daily top-up limit', 'Monthly top-up limit', 'Confirmations needed', 'Typical arrival time', 'Network fee (7 day median)', 'Smallest unit accepted']
  .map((label, i) => ({ subject, label, value: `test value ${tag}${i + 1}`, source: 'Test schedule', as_of: '2026-11-01' }));
const row = (coin: [string, string, string], net: [string, string, string], extra: Partial<SeoRow> = {}): SeoRow => ({
  status: 'ok', path: `/spend/${coin[0]}/${net[0]}`, indexable: true, fact_count: 8, coin: { slug: coin[0], symbol: coin[1], name: coin[2] }, network: { slug: net[0], name: net[1], chain: net[2] },
  facts: facts(`pair:${coin[0]}/${net[0]}`, `${coin[0]}-${net[0]}-`), links: [], lastmod: null, ...extra });
const usdtTrc = row(['usdt', 'USDT', 'Tether'], ['trc20', 'TRC20', 'TRON']);
const usdcSol = row(['usdc', 'USDC', 'USD Coin'], ['solana', 'Solana', 'Solana']);
const text = (b: ReturnType<typeof buildPage>) => [b.h1, ...b.paragraphs, ...b.steps, ...b.faq.flatMap((q) => [q.question, q.answer]), b.note ?? ''].join(' ');

test('a pair page with 8 facts has at least 250 words, every fact, and good metadata', () => {
  const b = buildPage('spend_pair', usdtTrc);
  assert.ok(b.words >= 250, `words ${b.words}`);
  for (const f of usdtTrc.facts) assert.ok(text(b).includes(f.value), `fact missing: ${f.label}`);
  assert.deepEqual(checkMeta({ title: b.title, description: b.description }, ' | PiggyBank'), []);
  assert.ok(b.faqHasData);
});
test('every family builds with valid metadata and no unfilled slot', () => {
  const wallet = { slug: 'example-wallet', name: 'Example Wallet', kind: 'wallet' };
  const pages = [
    buildPage('spend_coin', { ...usdtTrc, path: '/spend/usdt', facts: facts('coin:usdt', 'c'), networks: [{ slug: 'trc20', name: 'TRC20', chain: 'TRON' }, { slug: 'erc20', name: 'ERC20', chain: 'Ethereum' }] }),
    buildPage('topup', { ...usdtTrc, wallet, facts: [...usdtTrc.facts, ...facts('wallet:example-wallet', 'w').slice(0, 3)] }),
    buildPage('compare', { ...usdtTrc, coin: null, network: null, card: { slug: 'example-card', name: 'Example Card' }, facts: facts('own', 'o') }),
    buildPage('alternatives', { ...usdtTrc, coin: null, network: null, card: { slug: 'example-card', name: 'Example Card' }, facts: facts('own', 'o') })
  ];
  for (const b of pages) {
    assert.deepEqual(checkMeta({ title: b.title, description: b.description }, ' | PiggyBank'), [], b.title);
    assert.doesNotMatch(text(b), /undefined|null|\[object|NaN/);
    assert.doesNotMatch(text(b), /[\u2014\u2013]/);
    assert.ok(b.words >= 250, `${b.h1}: ${b.words} words`);
  }
  assert.match(pages[1]!.note!, /not affiliated with Example Wallet/);
  assert.match(pages[2]!.note!, /makes no claim about Example Card/);
});
test('no generated page states legality, identity-check rules or a guarantee', () => {
  for (const fam of ['spend_pair'] as const) for (const r of [usdtTrc, usdcSol]) assert.doesNotMatch(text(buildPage(fam, r)), FORBIDDEN);
  for (const bad of ['Legal in Canada', 'No ID required', 'guaranteed approval', 'fully anonymous']) assert.match(bad, FORBIDDEN);
});
test('a missing fact drops its sentence instead of leaving a filler line', () => {
  const b = buildPage('spend_pair', { ...usdtTrc, facts: usdtTrc.facts.slice(0, 2) });
  assert.equal(b.facts.length, 2);
  assert.equal(b.faqHasData, false);
  assert.doesNotMatch(text(b), /Daily top-up limit/);
});
test('two sibling pages are not near duplicates (five-word shingles, similarity under 0.5)', () => {
  const shingles = (s: string) => { const w = s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean); const out = new Set<string>(); for (let i = 0; i + 5 <= w.length; i++) out.add(w.slice(i, i + 5).join(' ')); return out; };
  const a = shingles(text(buildPage('spend_pair', usdtTrc))), b = shingles(text(buildPage('spend_pair', usdcSol)));
  const both = [...a].filter((x) => b.has(x)).length;
  const sim = both / (a.size + b.size - both);
  assert.ok(sim < 0.5, `similarity ${sim.toFixed(2)}`);
  assert.ok(wordCount('a b  c') === 3);
});

test('a paused route says so, offers nothing and links to what is open', () => {
  const net = pausedNote({ ...usdtTrc, status: 'paused', facts: [], networks: [{ slug: 'polygon', name: 'Polygon', chain: 'Polygon' }] });
  assert.match(net.h1, /USDT on TRC20 is paused/); assert.match(net.lead, /send nothing on this network/);
  assert.deepEqual(net.links.map((l) => l.path), ['/spend/usdt/polygon', '/spend']);
  const coin = pausedNote({ ...usdtTrc, status: 'paused', network: null, networks: [] });
  assert.match(coin.lead, /in this coin/); assert.deepEqual(coin.links.map((l) => l.path), ['/spend']);
  assert.deepEqual(checkMeta({ title: net.title, description: net.description }, ' | PiggyBank'), []);
});
