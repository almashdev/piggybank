import { pointed } from './shared/sums.ts';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playable, type Block, columnWidths, inline } from './blocks.ts';
import { routeFor } from './routes.ts';
import { createPublicApi } from './publicApi.ts';

test('inline links split text and links', () => {
  assert.deepEqual(inline('See [fees](/fees) and [GeoNames](https://www.geonames.org).'), [{ text: 'See ' }, { text: 'fees', path: '/fees' }, { text: ' and ' }, { text: 'GeoNames', path: 'https://www.geonames.org' }, { text: '.' }]);
  assert.deepEqual(inline('plain'), [{ text: 'plain' }]);
});

test('every site address opens the screen parity.json names for it', () => {
  const name = (h: string) => { const t = routeFor(h); return t.kind === 'screen' ? t.name : t.kind; };
  assert.equal(name('/'), 'Home');
  assert.equal(name('/spend'), 'Spend');
  assert.equal(name('/spend/btc'), 'SpendItem');
  assert.equal(name('/spend/btc/ethereum'), 'SpendItemItem');
  assert.equal(name('/spend/btc/ethereum/in/canada'), 'SpendItemItemRest');
  assert.equal(name('/spend/btc/for/travel'), 'SpendItemItemRest');
  assert.equal(name('/crypto/bitcoin/travel/in/canada'), 'CryptoItemRest');
  assert.equal(name('/crypto-list/b'), 'CryptoListItem');
  assert.equal(name('/compare/coins/btc-vs-eth'), 'CompareItemRest');
  assert.equal(name('/compare/x-vs-piggybank'), 'CompareItem');
  assert.equal(name('/alternatives/x/for/travel'), 'AlternativesItemRest');
  assert.equal(name('/top-up/btc/ethereum/from/binance'), 'TopUpItemItemFromItem');
  assert.equal(name('/legal/privacy'), 'LegalItem');
  assert.equal(name('/in/canada'), 'InItem');
  assert.equal(name('/careers/dev'), 'CareersItem');
  assert.equal(name('/nothing/here'), 'SitePage');
  for (const p of ['/tiers', '/vault', '/concierge', '/refer', '/guides', '/guides/top-up', '/rewards-terms', '/cardholder-terms', '/freeze-policy', '/support', '/delete-account']) assert.equal(name(p), 'SitePage');   // a new page opens with no app update
  assert.equal(name('https://example.com'), 'external');
  assert.deepEqual(routeFor('/contact?bot=soon'), { kind: 'screen', name: 'Contact', params: { path: '/contact?bot=soon' } });
});

test('the public API asks the right addresses', async () => {
  const seen: string[] = [];
  const c = { get: async (p: string) => { seen.push(`GET ${p}`); return { ok: true as const, data: {} as never }; }, post: async (p: string, b?: unknown) => { seen.push(`POST ${p} ${JSON.stringify(b)}`); return { ok: true as const, data: {} as never }; } };
  const api = createPublicApi(c);
  await api.page('/'); await api.page('/spend/btc'); await api.search('top up'); await api.telegram('/fees', null);
  assert.deepEqual(seen, ['GET /page', 'GET /page/spend/btc', 'GET /public/search?q=top%20up', 'POST /public/telegram {"from":"/fees","vid":null}']);
});

test('page search keeps the matching items', async () => {
  const { filterBlocks } = await import('./blocks.ts');
  const blocks = [{ t: 'heading', level: 1, text: 'Coins' }, { t: 'links', items: [{ label: 'Bitcoin', path: '/crypto/bitcoin' }, { label: 'Dogecoin', path: '/crypto/dogecoin' }] }, { t: 'text', text: 'Ask in the bot' }] as import('./blocks.ts').Block[];
  assert.equal(filterBlocks(blocks, '').length, 3);
  assert.deepEqual(filterBlocks(blocks, 'doge'), [{ t: 'links', items: [{ label: 'Dogecoin', path: '/crypto/dogecoin' }] }]);
  assert.equal(filterBlocks(blocks, 'zzz').length, 0);
});
test('a table never breaks a word: columns that do not fit side by side become short lists', () => {
  const sum = (rows: string[][]) => columnWidths(rows, 13, 8).reduce((a, b) => a + b, 0);
  const [first, second] = columnWidths([['Line', 'Year 1'], ['New cardholders', '10']], 13, 8);
  assert.ok(first! > 'cardholders'.length * 7 && second! < first!, 'the column with the long word is the wide one');
  assert.ok(sum([['', 'Piglet', 'Truffle', 'Vault'], ['Single-use cards', 'Pink PVC, numberless', 'Spend $5,000 in 90 days', 'Spend $25,000 in 90 days']]) <= 361, 'the three cards still stand side by side');
});
test('the coin finder, status emails and the sums of the calculators', async () => {
  const seen: string[] = [];
  const c = { get: async (p: string) => { seen.push(`GET ${p}`); return { ok: true as const, data: {} as never }; }, post: async (p: string, b?: unknown) => { seen.push(`POST ${p} ${JSON.stringify(b)}`); return { ok: true as const, data: {} as never }; } };
  const api = createPublicApi(c);
  await api.coins('a b'); await api.statusUpdates('ada@example.test');
  assert.deepEqual(seen, ['GET /public/coins?q=a%20b', 'POST /public/status-updates {"email":"ada@example.test"}']);
  const { topUp, typed } = await import('./shared/sums.ts');
  assert.deepEqual([typed('1,000'), typed('$1,250.50'), typed('10,50'), typed('12,345,678'), typed('0.5'), typed('12,50'), typed('$1,250'), typed('0,005')], [1000, 1250.5, 10.5, 12345678, 0.5, 12.5, 1250, 0.005]);
  assert.ok(Number.isNaN(typed('')) && Number.isNaN(typed('abc')) && Number.isNaN(typed('1.2.3')));
  const q = topUp('target', 100_000, 400);
  assert.deepEqual([q.send, q.fee, q.net], [104_167, 4_167, 100_000]);   // $1,000 on the card at 4%: 1000 / 0.96
});

test('on an iPhone the games page shows only the free game', () => {
  const b = [{ t: 'heading', level: 1, text: 'Guess the cookies' }, { t: 'game', title: 'x', prizes: ['y'] }, { t: 'lanes', title: 'Right network', text: '', routes: [] }, { t: 'cta', kind: 'telegram', label: 'Get the card' }] as Block[];
  assert.deepEqual(playable('/play', b, false).map((x) => x.t), ['lanes', 'cta']); assert.equal(playable('/play', b, true).length, 4); assert.equal(playable('/fees', b, false).length, 4);
  assert.deepEqual(playable('/play?utm_source=x', b, false).map((x) => x.t), ['lanes', 'cta']);
  const home = [{ t: 'cta', kind: 'go', label: 'Play for a welcome prize', path: '/play' }] as Block[];
  assert.equal((playable('/', home, false)[0] as { label: string }).label, 'Play the free game'); assert.equal((playable('/', home, true)[0] as { label: string }).label, 'Play for a welcome prize');
});

test('every page that reads an amount uses the one rule for commas', () => {
  const read = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
  for (const f of ['./screens/account/AccountTopup.tsx', './screens/account/CardTools.tsx', './screens/public/Calc.tsx', '../../../src/features/site/calc.tsx']) {
    assert.match(read(f), /typed\((amount|text)\)/, f); assert.doesNotMatch(read(f), /Number\((amount|text)\.replace/, f);
  }
  assert.match(read('./ui/ui.tsx'), /onChangeText!\(pointed\(t\)\)/);
  // key by key: a person who types 1,250 never ends at 1.25
  assert.deepEqual(['1', '1,', '1,2', '1,25', '1,250', '1,250.', '1,250.5', ',5', '12,50', '-0,005', '-1,250'].map(pointed), ['1', '1.', '1.2', '1.25', '1250', '1250.', '1250.5', '0.5', '12.50', '-0.005', '-1250']);
  // an iPhone's decimal keys have no minus: a field that takes money off needs the other number keyboard
  assert.match(read('./screens/staff/StaffCardholdersItem.tsx'), /negative takes money off\)', kind: 'signed'/);
});
