import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rankItems } from '../../../packages/kit/src/search/rank.ts';
import { dialogItems } from './dialog-items.ts';

test('the dialog list keeps every kind, drops repeats and ranks a title first', () => {
  const items = dialogItems([
    { path: '/fees', title: 'Fees and limits', text: 'What the card costs', kind: 'Page' },
    { path: '/faq', title: 'How do I top up?', text: 'Send a coin to the address in the bot', kind: 'Question' },
    { path: '/faq', title: 'How do I top up?', text: 'Send a coin to the address in the bot', kind: 'Question' },
    { path: '/spend/usdt', title: 'USDT', text: 'Top up the card with USDT', kind: 'Guide' }
  ]);
  assert.equal(items.length, 3);
  assert.equal(rankItems(items, 'fees')[0]?.h, '/fees');
  assert.equal(rankItems(items, 'top up')[0]?.h, '/faq');
});
