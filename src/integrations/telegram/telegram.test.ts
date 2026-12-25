import { test } from 'node:test';
import assert from 'node:assert/strict';
import { botLink, FakeTelegram, groupChat, hasCardNumber, maskCards, parseCallback, parseGroup, parseUpdate, realTelegram } from './index.ts';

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
test('500 coin amounts and addresses pass the card number check; a real card number in the same words does not', () => {
  for (let i = 0; i < 500; i++) {
    const amount = `${Math.floor(Math.random() * 30)}.${String(Math.floor(Math.random() * 1e18)).padStart(18, '0')}`, hex = Array.from({ length: 40 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
    const t = `You send ${amount} BNB on BNB Smart Chain\nto\n0x${hex}`;
    assert.equal(hasCardNumber(t), false, t);
    assert.equal(maskCards(t), t);
  }
  assert.ok(hasCardNumber('You send 0.5 BNB, card 4000 0000 0000 0002'));
});
test('card numbers, CVV and PIN people write are taken out; other numbers stay', () => {
  assert.equal(maskCards('card 4000-0000-0000-0002 exp 12/30'), 'card [card number hidden] exp 12/30');
  assert.equal(maskCards('4000000000000002 123'), '[card number hidden] 123');
  assert.equal(maskCards('4000 0000 0000 0002 123 and 5555555555554444'), '[card number hidden] 123 and [card number hidden]');
  assert.equal(maskCards('my pin is 4821, CVV:123'), 'my pin is [hidden], CVV:[hidden]');
  for (const t of ['order 4000000000000003', 'call +1 555 0100 today', 'PB-123456', 'tx 0x4000000000000002ab4000000000000002ab']) assert.equal(maskCards(t), t);
});
test('photos, files and what the bot cannot read', () => {
  const m = (o: Record<string, unknown>) => parseUpdate({ update_id: 7, message: { message_id: 3, chat: { id: 1, type: 'private' }, from: { id: 1 }, ...o } });
  assert.deepEqual(m({ photo: [{ file_id: 'small', file_size: 1 }, { file_id: 'big', file_size: 9 }], caption: 'look' })!.media, { file_id: 'big', name: 'photo', size: 9 });
  assert.equal(m({ photo: [{ file_id: 'big' }], caption: 'look' })!.text, 'look');
  assert.deepEqual(m({ document: { file_id: 'f', file_name: 'receipt.pdf', file_size: 5 } })!.media, { file_id: 'f', name: 'receipt.pdf', size: 5 });
  assert.equal(m({ voice: { file_id: 'v' } })!.media, 'other');
  assert.equal(m({ text: 'more', reply_to_message: { text: 'Case PB-000123' } })!.reply_text, 'Case PB-000123');
});
test('groups: who joined, links, an answered person, an admin writing as the group, the bot coming and going', () => {
  const g = (o: Record<string, unknown>, k = 'message') => parseGroup({ update_id: 1, [k]: { message_id: 5, chat: { id: -100, type: 'supergroup', title: 'G' }, from: { id: 9, first_name: 'Kim' }, ...o } });
  assert.equal(g({ new_chat_members: [{ id: 11, first_name: 'New' }] })!.kind, 'join');
  assert.equal(g({ text: 'see t.me/other' })!.links, true);
  assert.equal(g({ text: 'https://x.example.test', entities: [{ type: 'url' }] })!.links, true);
  assert.equal(g({ text: 'hello' })!.links, false);
  assert.deepEqual(g({ text: '/ban', reply_to_message: { from: { id: 12, first_name: 'Bad' } } })!.target, { id: 12, name: 'Bad' });
  assert.equal(g({ text: 'x', sender_chat: { id: -100 } })!.as_group, true);
  assert.equal(g({ new_chat_member: { status: 'left' } }, 'my_chat_member')!.kind, 'removed');
  assert.equal(g({ old_chat_member: { status: 'left' }, new_chat_member: { status: 'member' } }, 'my_chat_member')!.first, true);
  assert.equal(g({ old_chat_member: { status: 'member' }, new_chat_member: { status: 'administrator' } }, 'my_chat_member')!.first, undefined);
  assert.equal(g({ migrate_to_chat_id: -200 })!.to, -200);
});
test('the real client: code style, copy and in-app buttons, a photo, the profile, and an edit with the same words', async () => {
  const calls: Array<{ m: string; b: Record<string, unknown> | FormData }> = [];
  let answer: Record<string, unknown> = { ok: true, result: { message_id: 9, status: 'administrator' } };
  const tg = realTelegram('x', (async (u: string, init: RequestInit) => { calls.push({ m: u.split('/').at(-1)!, b: init.body instanceof FormData ? init.body : JSON.parse(String(init.body)) as Record<string, unknown> }); return new Response(JSON.stringify(answer)); }) as typeof fetch);
  await tg.sendMessage(1, '🐷 send to TADDR', { code: ['TADDR'], replyTo: 4, buttons: [[{ text: 'Copy', copy: 'TADDR' }, { text: 'Open', app: 'https://x.test/tg' }]] });
  const b = calls[0]!.b as Record<string, unknown>;
  assert.deepEqual(b.entities, [{ type: 'code', offset: 11, length: 5 }]);
  assert.deepEqual(b.reply_markup, { inline_keyboard: [[{ text: 'Copy', copy_text: { text: 'TADDR' } }, { text: 'Open', web_app: { url: 'https://x.test/tg' } }]] });
  assert.deepEqual(b.reply_parameters, { message_id: 4, allow_sending_without_reply: true });
  await tg.sendPhoto(1, new Uint8Array([1]), 'Scan');
  assert.equal((calls[1]!.b as FormData).get('caption'), 'Scan');
  assert.equal(await tg.setProfile({ commands: [{ command: 'home', description: 'Menu' }], description: 'D', short: 'S', menu: { text: 'My account', url: 'https://x.test/tg' } }), true);
  assert.deepEqual(calls.slice(2).map((c) => c.m), ['setMyCommands', 'setMyDescription', 'setMyShortDescription', 'setChatMenuButton']);
  assert.equal(await tg.member(-1, 2), 'admin');
  answer = { ok: false, description: 'Bad Request: message is not modified' };
  assert.deepEqual(await tg.sendMessage(1, 'same', { editMessageId: 9 }), { ok: true, messageId: 9 });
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
