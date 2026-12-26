import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fresh, KEEP } from './kept.ts';

const kept = (p: string) => KEEP.some((k) => k.test(p));
test('public pages are kept, and nothing private or out of date', () => {
  for (const p of ['/page', '/page/fees', '/page/guides/what-is-a-crypto-card', '/page/legal/privacy', '/public/shell']) assert.ok(kept(p), p);
  for (const p of ['/page/status', '/page/unsubscribe', '/page/fees?e=a', '/page/investors', '/page/partners/x', '/page/play', '/page/search', '/home', '/card', '/account/cards', '/account/thread', '/staff/me', '/partner/abc', '/public/chat/read', '/public/search?q=a']) assert.ok(!kept(p), p);
});
test('a copy goes after seven days', () => {
  const now = Date.parse('2026-12-26T12:00:00Z');
  assert.ok(fresh('2026-12-20T12:00:01Z', now)); assert.ok(!fresh('2026-12-19T12:00:00Z', now)); assert.ok(!fresh('not a date', now));
});
