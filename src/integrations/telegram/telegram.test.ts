import { test } from 'node:test';
import assert from 'node:assert/strict';
import { botLink, FakeTelegram, parseUpdate, realTelegram } from './index.ts';

const upd = (over: Record<string, unknown> = {}) => ({ update_id: 7, message: { message_id: 3, text: '/start tok_abcdefgh12345678', chat: { id: 555010001, type: 'private' }, from: { id: 555010001, username: 'pat_test', first_name: 'Pat' }, ...over } });

test('a private text message is parsed', () => {
  assert.deepEqual(parseUpdate(upd()), { update_id: 7, chat_id: 555010001, user_id: 555010001, text: '/start tok_abcdefgh12345678', username: 'pat_test', first_name: 'Pat', message_id: 3 });
});
test('groups, bots, edits and empty messages are ignored', () => {
  assert.equal(parseUpdate(upd({ chat: { id: -100, type: 'group' } })), null);
  assert.equal(parseUpdate(upd({ from: { id: 1, is_bot: true } })), null);
  assert.equal(parseUpdate({ update_id: 1, edited_message: {} }), null);
  assert.equal(parseUpdate(upd({ text: '   ' })), null);
  assert.equal(parseUpdate(null), null);
});
test('the deep link carries the token', () => {
  assert.equal(botLink('PiggyTestBot', 'tok_1'), 'https://t.me/PiggyTestBot?start=tok_1');
  assert.equal(botLink('PiggyTestBot'), 'https://t.me/PiggyTestBot');
});
test('a 403 from Telegram is reported as blocked, so the sender stops retrying', async () => {
  const tg = realTelegram('x', (async () => new Response(JSON.stringify({ ok: false, description: 'Forbidden: bot was blocked by the user' }), { status: 403 })) as typeof fetch);
  const r = await tg.sendMessage(1, 'hi');
  assert.equal(r.ok, false);
  assert.match(r.error!, /^blocked: /);
});
test('the fake records messages', async () => {
  const f = new FakeTelegram();
  assert.equal((await f.sendMessage(1, 'hi')).ok, true);
  assert.deepEqual(f.sent, [{ chatId: 1, text: 'hi' }]);
});
