import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeTelegram } from '../../integrations/telegram/index.ts';
import { containsPan } from '../../integrations/issuer/normalize.ts';
import { makeBot, type Db } from './bot.ts';

const ME = 555010001;
const msg = (text: string, id = Math.floor(Math.random() * 1e9)) => ({ update_id: id, message: { message_id: 1, text, chat: { id: ME, type: 'private' }, from: { id: ME, username: 'pat_test', first_name: 'Pat' } } });
const press = (data: string, id = Math.floor(Math.random() * 1e9)) => ({ update_id: id, callback_query: { id: `q${id}`, data, from: { id: ME }, message: { message_id: 77, chat: { id: ME, type: 'private' } } } });
function harness(answers: Record<string, unknown | ((a: Record<string, unknown>) => unknown)> = {}) {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const db: Db = async <T,>(fn: string, args: Record<string, unknown>) => {
    calls.push({ fn, args });
    const a = answers[fn];
    if (typeof a === 'function') return (a as (x: Record<string, unknown>) => unknown)(args) as T;
    if (a !== undefined) return a as T;
    if (fn === 'bot_gate') return { dup: false, limited: false } as T;
    if (fn === 'bot_web_link') return 'ab'.repeat(24) as T;
    if (fn === 'bot_buttons' || fn === 'bot_prepare') return { confirm: 'a'.repeat(32), cancel: 'b'.repeat(32) } as T;
    return {} as T;
  };
  const tg = new FakeTelegram();
  const bot = makeBot({ db, tg, origin: 'https://piggybank.example.test', quote: async () => ({ ok: true }), statementCsv: async () => null, officialHandles: async () => ['piggybankcardsbot'] });
  return { bot, tg, calls };
}

test('groups: the bot says to message it directly and leaves', async () => {
  const h = harness();
  assert.equal(await h.bot.handle({ update_id: 1, message: { text: 'hi', chat: { id: -100, type: 'group' }, from: { id: ME } } }), 'group');
  assert.deepEqual(h.tg.left, [-100]);
});
test('a repeated update does nothing; too many get a slow down', async () => {
  const dup = harness({ bot_gate: { dup: true } });
  assert.equal(await dup.bot.handle(msg('/balance')), 'dup');
  assert.equal(dup.tg.sent.length, 0);
  const lim = harness({ bot_gate: { dup: false, limited: true } });
  assert.equal(await lim.bot.handle(msg('/balance')), 'limited');
  assert.match(lim.tg.sent[0]!.text, /Slow down/);
});
test('/start keys the account to the Telegram user, warns about phishing, and opens the website for terms and PIN', async () => {
  const h = harness({ bot_start: { new: true, terms_ok: false, pin_set: false } });
  await h.bot.handle(msg('/start ref_abc12345'));
  const start = h.calls.find((c) => c.fn === 'bot_start')!;
  assert.equal(start.args.p_tg, ME);
  assert.equal(start.args.p_ref, 'abc12345');
  assert.match(h.tg.sent[0]!.text, /never ask for your PIN, CVV or Telegram code/);
  assert.match(JSON.stringify(h.tg.sent[0]!.buttons), /\/account\/tg\?t=/);
});
test('the home menu has at most 6 buttons, 3 to a row', async () => {
  const h = harness();
  await h.bot.handle(msg('/home'));
  const b = h.tg.sent[0]!.buttons!;
  assert.ok(b.flat().length <= 6 && b.every((r) => r.length <= 3));
});
test('/balance: amounts first, at most 4 lines, then buttons', async () => {
  const h = harness({ bot_get: { balance_cents: 31740, pending_cents: 4218, points_available: 2500, points_value_cents: 1250, points_pending: 42, tier_name: 'Piglet', next_tier_name: 'Truffle', next_tier_cents: 500000, spend_90d_cents: 100000 } });
  await h.bot.handle(msg('/balance'));
  const t = h.tg.sent[0]!.text;
  assert.match(t.split('\n')[0]!, /^💰 \$317\.40 available/);
  assert.ok(t.split('\n').length <= 5);
});
test('a button press runs the server-side nonce once and edits the message in place', async () => {
  const h = harness({ bot_callback: { ok: true, say: '🧊 Card frozen. Payments stop now.' } });
  await h.bot.handle(press(`n:${'c'.repeat(32)}`));
  assert.deepEqual(h.calls.find((c) => c.fn === 'bot_callback')!.args, { p_tg: ME, p_nonce: 'c'.repeat(32) });
  assert.equal(h.tg.answers.length, 1);
  assert.equal(h.tg.sent[0]!.edit, 77);
  assert.equal(h.tg.sent[0]!.buttons, undefined);
});
test('a stale button says so', async () => {
  const h = harness({ bot_callback: { ok: false, stale: true, say: 'This button has expired. Start again.' } });
  await h.bot.handle(press(`n:${'d'.repeat(32)}`));
  assert.equal(h.tg.answers[0]!.text, 'This button has expired.');
});
test('an action that needs the PIN gets a one-time secure web link, never a PIN prompt in the chat', async () => {
  const h = harness({ bot_callback: { ok: false, needs_web: true, token: 'e'.repeat(36), say: '🔐 This needs your PIN.' } });
  await h.bot.handle(press(`n:${'e'.repeat(32)}`));
  assert.match(JSON.stringify(h.tg.sent[0]!.buttons), /\/account\/confirm\?t=e{36}/);
  assert.doesNotMatch(h.tg.sent[0]!.text, /type your pin|send your pin/i);
});
test('/verify tells the official handle from a fake one', async () => {
  const h = harness();
  await h.bot.handle(msg('/verify @piggybankcardsbot'));
  await h.bot.handle(msg('/verify @piggybank_support_help'));
  assert.match(h.tg.sent[0]!.text, /^✅/);
  assert.match(h.tg.sent[1]!.text, /NOT PiggyBank/);
});
test('a card number from anywhere never leaves the bot', async () => {
  const h = harness({ bot_get: { total: 1, rows: [{ amount_cents: -100, merchant: 'SHOP 4000 0000 0000 0002', status: 'settled', at: '2026-11-20T10:00:00Z' }] } });
  await h.bot.handle(msg('/tx'));
  assert.ok(h.tg.sent.every((m) => !containsPan(m.text)));
});
test('plain text goes to the support inbox; team commands go to the team door with confirm buttons', async () => {
  const h = harness({ bot_admin: { say: 'Freeze every card of 1234abcd?', confirm: 'f'.repeat(32), cancel: '0'.repeat(32) } });
  assert.equal(await h.bot.handle(msg('my card does not work')), 'inbox');
  await h.bot.handle(msg('/a_freeze 1234abcd unusual_activity'));
  assert.deepEqual(h.calls.find((c) => c.fn === 'bot_admin')!.args, { p_tg: ME, p_cmd: 'a_freeze', p_args: '1234abcd unusual_activity' });
  assert.equal(h.tg.sent.at(-1)!.buttons![0]!.length, 2);
});
test('no account yet: a refusal sends the person to /start', async () => {
  const h = harness({ bot_get: () => { throw Object.assign(new Error('No PiggyBank account is linked to this Telegram account. Tap /start to open one.'), { code: '42501' }); } });
  await h.bot.handle(msg('/balance'));
  assert.match(h.tg.sent[0]!.text, /Tap \/start/);
});
