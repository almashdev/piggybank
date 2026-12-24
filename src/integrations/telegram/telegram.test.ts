import { test } from 'node:test';
import assert from 'node:assert/strict';
import { botLink, FakeTelegram, groupChat, parseCallback, parseUpdate, realTelegram } from './index.ts';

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
test('a card number is never sent: the guard refuses the message and the document', async () => {
  const f = new FakeTelegram();
  assert.match((await f.sendMessage(1, 'your card 4000 0000 0000 0002')).error!, /card number/);
  assert.match((await f.sendDocument(1, 'x.csv', new TextEncoder().encode('4000000000000002'))).error!, /card number/);
  assert.equal(f.sent.length + f.documents.length, 0);
  let called = false;
  const real = realTelegram('x', (async () => { called = true; return new Response('{}'); }) as typeof fetch);
  assert.equal((await real.sendMessage(1, '4000-0000-0000-0002')).ok, false);
  assert.equal(called, false);
});
test('buttons and edits are sent as an inline keyboard (3 to a row at most)', async () => {
  let body: Record<string, unknown> = {};
  const real = realTelegram('x', (async (_u: string, init: RequestInit) => { body = JSON.parse(String(init.body)); return new Response(JSON.stringify({ ok: true, result: { message_id: 9 } })); }) as typeof fetch);
  await real.sendMessage(1, 'hi', { buttons: [[{ text: 'A', data: 'n:1' }, { text: 'B', data: 'n:2' }, { text: 'C', data: 'n:3' }, { text: 'D', data: 'n:4' }]] });
  assert.equal((body.reply_markup as { inline_keyboard: unknown[][] }).inline_keyboard[0]!.length, 3);
  await real.sendMessage(1, 'done', { editMessageId: 9 });
  assert.equal(body.message_id, 9);
});
test('button presses and group chats are read', () => {
  const cb = { update_id: 8, callback_query: { id: 'q1', data: 'n:abc', from: { id: 555010001 }, message: { message_id: 4, chat: { id: 555010001, type: 'private' } } } };
  assert.deepEqual(parseCallback(cb), { update_id: 8, callback_id: 'q1', user_id: 555010001, chat_id: 555010001, message_id: 4, data: 'n:abc', username: undefined });
  assert.equal(parseCallback({ ...cb, callback_query: { ...cb.callback_query, message: { message_id: 4, chat: { id: -1, type: 'group' } } } }), null);
  assert.equal(groupChat({ message: { chat: { id: -100, type: 'supergroup' } } }), -100);
  assert.equal(groupChat(upd()), null);
});

test('the bot leaves groups, but stays in our own status channel', () => {
  const was = process.env.TELEGRAM_CHANNEL_ID;
  process.env.TELEGRAM_CHANNEL_ID = '@ExampleStatus';
  try {
    assert.equal(groupChat({ my_chat_member: { chat: { id: -1001, type: 'channel', username: 'examplestatus' } } }), null);
    assert.equal(groupChat({ my_chat_member: { chat: { id: -1002, type: 'channel', username: 'other' } } }), -1002);
  } finally { if (was === undefined) delete process.env.TELEGRAM_CHANNEL_ID; else process.env.TELEGRAM_CHANNEL_ID = was; }
});
test('health: no webhook, or messages that do not arrive, is not healthy', async () => {
  const run = async (w: object) => (await realTelegram('t', (async (u: string) => Response.json(String(u).endsWith('getMe') ? { ok: true, result: {} } : { ok: true, result: w })) as unknown as typeof fetch).health()).ok;
  assert.equal(await run({ url: '' }), false);
  assert.equal(await run({ url: 'https://example.test/x', pending_update_count: 5, last_error_date: Math.floor(Date.now() / 1000) }), false);
  assert.equal(await run({ url: 'https://example.test/x', pending_update_count: 0, last_error_date: Math.floor(Date.now() / 1000) }), true);
  assert.equal((await realTelegram('t', (async () => Response.json({ ok: false, description: 'Unauthorized' }, { status: 401 })) as unknown as typeof fetch).health()).ok, false);
});
