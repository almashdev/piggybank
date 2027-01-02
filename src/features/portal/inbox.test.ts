import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inboxHref, parseOpen } from './inbox.ts';

test('only a real conversation opens', () => {
  assert.deepEqual(parseOpen('telegram:555010077'), { channel: 'telegram', ref: '555010077' });
  assert.deepEqual(parseOpen('case:00000000-0000-4000-8000-000000000001'), { channel: 'case', ref: '00000000-0000-4000-8000-000000000001' });
  assert.equal(parseOpen('email:00000000-0000-4000-8000-000000000001')?.channel, 'email');
  assert.equal(parseOpen('lead:00000000-0000-4000-8000-000000000001')?.channel, 'lead');
  for (const bad of [undefined, '', 'telegram:abc', 'chat:1', 'email:1', 'toString:1', 'case:x y']) assert.equal(parseOpen(bad), null, String(bad));
});
test('the address keeps the filter and leaves out what is the default', () => {
  assert.equal(inboxHref({}), '/staff/inbox');
  assert.equal(inboxHref({ show: 'waiting', open: 'telegram:1' }), '/staff/inbox?open=telegram:1');
  assert.equal(inboxHref({ show: 'all', channel: 'chat' }), '/staff/inbox?show=all&channel=chat');
  assert.equal(inboxHref({ q: 'top up', open: 'telegram:1' }), '/staff/inbox?q=top+up&open=telegram:1');
});
