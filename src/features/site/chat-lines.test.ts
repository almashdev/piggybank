import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatLines } from './chat-lines.ts';

test('a page of its own gets its own line first, four at most; legal pages stay silent', () => {
  assert.equal(chatLines('/fees')?.[0], 'Ask which fee applies to you, and when.');
  for (const p of ['/', '/fees', '/tiers', '/contact', '/guide/start']) { const l = chatLines(p)!; assert.ok(l.length >= 3 && l.length <= 4 && new Set(l).size === l.length, p); }
  for (const p of ['/legal/privacy', '/unsubscribe', '/delete-account', '/play']) assert.equal(chatLines(p), null, p);
});
test('no line names a number or makes a promise', () => {
  for (const p of ['/', '/fees', '/top-up', '/tiers', '/physical-card', '/concierge', '/licensing', '/faq', '/contact']) for (const l of chatLines(p)!) assert.doesNotMatch(l, /\d|guarant|anonym|free|kyc|safe/i, l);
});
