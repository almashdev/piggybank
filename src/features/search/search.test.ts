import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchItems, snippet, tokens, type SearchItem } from './index-items.ts';

const ITEMS: SearchItem[] = [
  { path: '/fees', title: 'Fees and limits', text: 'The published fee schedule', words: 'usdt cost', kind: 'Page' },
  { path: '/faq', title: 'What does it cost?', text: 'The Fees and limits page shows the schedule.', kind: 'Question' },
  { path: '/spend/usdt/trc20', title: 'USDT on TRON', text: 'Top up the card with USDT on TRON', kind: 'Guide' }
];
test('every word must match, and a title match ranks first', () => {
  assert.deepEqual(searchItems(ITEMS, 'fees').map((h) => h.path), ['/fees', '/faq']);
  assert.deepEqual(searchItems(ITEMS, 'usdt tron').map((h) => h.path), ['/spend/usdt/trc20']);
  assert.deepEqual(searchItems(ITEMS, 'usdt fees').map((h) => h.path), ['/fees']);   // by the page's own search words
  assert.deepEqual(searchItems(ITEMS, 'usdt careers'), []);
  assert.deepEqual(searchItems(ITEMS, '  '), []);
  assert.deepEqual(searchItems(ITEMS, '<script>'), []);
});
test('a question comes before a coin page that only carries the word as a search word', () => {
  const coins: SearchItem[] = ['Bitcoin', 'Dai'].map((n) => ({ path: `/crypto/${n}`, title: n, text: `Can ${n} top up the card?`, words: 'fees', kind: 'Guide' }));
  const cost: SearchItem = { path: '/faq#cost', title: 'What does it cost?', text: '4% when you top up.', words: 'fees', kind: 'Question' };
  assert.equal(searchItems([...coins, cost], 'fees')[0]!.path, '/faq#cost');
});
test('queries are cut to words; a long text gets a short snippet around the match', () => {
  assert.deepEqual(tokens('USDT, usdt & TRC-20!'), ['usdt', 'trc', '20']);
  const long = `${'intro words '.repeat(30)}the needle is here ${'more words '.repeat(30)}`;
  const s = snippet(long, 'needle');
  assert.ok(s.includes('needle') && s.length < 180 && s.startsWith('... '));
});
