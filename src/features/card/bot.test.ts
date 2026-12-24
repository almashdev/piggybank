import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeTelegram } from '../../integrations/telegram/index.ts';
import { containsPan } from '../../integrations/issuer/normalize.ts';
import { COMMANDS, makeBot, type Db } from './bot.ts';

const ME = 555010001;
const msg = (text: string, id = Math.floor(Math.random() * 1e9)) => ({ update_id: id, message: { message_id: 1, text, chat: { id: ME, type: 'private' }, from: { id: ME, username: 'pat_test', first_name: 'Pat' } } });
const press = (data: string, id = Math.floor(Math.random() * 1e9)) => ({ update_id: id, callback_query: { id: `q${id}`, data, from: { id: ME }, message: { message_id: 77, chat: { id: ME, type: 'private' } } } });
const QID = '11111111-1111-1111-1111-111111111111', CARD = '22222222-2222-2222-2222-222222222222', CARD2 = '33333333-3333-3333-3333-333333333333', TX = '44444444-4444-4444-4444-444444444444';
const QUOTE = { ok: true, quote: { id: QID, send: '104.17', symbol: 'USDT', network: 'TRON', fee_bps: 400, fee_cents: 417, net_cents: 10000, expires_at: '2027-01-05T17:30:00Z' } };
const ASSETS = { fee_bps: 400, assets: [{ id: 'usdt-trc20', symbol: 'USDT', network_label: 'TRON (TRC-20)', maintenance: null }, { id: 'usdt-erc20', symbol: 'USDT', network_label: 'Ethereum (ERC-20)', maintenance: null }, { id: 'btc-bitcoin', symbol: 'BTC', network_label: 'Bitcoin', maintenance: null }, { id: 'sol-solana', symbol: 'SOL', network_label: 'Solana', maintenance: 'back at 18:00' }], deposits: [], quotes: [] };
const card = (o: Record<string, unknown> = {}) => ({ id: CARD, label: 'Main card ···· 4821', kind: 'virtual', status: 'active', frozen_by: null, per_tx_usd: null, daily_usd: 300, monthly_usd: null, spent_today: 1200, spent_month: 5000, ...o });
const CARDS = { cards: [card(), card({ id: CARD2, label: 'Trips ···· 1177' })], tier: { name: 'Piglet', virtual_max: 2, disposable: false, tx_usd: 2500, day_usd: 2500, month_usd: 10000 }, pause_until: null };
const PAY = { id: TX, at: '2026-11-20T10:00:00Z', kind: 'purchase', status: 'settled', merchant: 'Test Shop', merchant_id: 'm1', category: 'Shopping', amount_cents: -4218, card: 'Main card', decline_code: null, decline: null, points: 1, dispute: null, dispute_until: '2099-01-01T00:00:00Z' };
/** bot_get by op */
const reads = (o: Record<string, unknown>) => (a: Record<string, unknown>) => { const v = ({ funding: ASSETS, topup_start: { last: null }, cards: CARDS, tx: PAY, txs: { total: 1, rows: [PAY] }, ...o } as Record<string, unknown>)[String(a.p_op)]; return typeof v === 'function' ? (v as (x: unknown) => unknown)(a.p) : v ?? {}; };
const texts = (h: { tg: FakeTelegram }) => h.tg.sent.map((m) => m.text);
const keys = (h: { tg: FakeTelegram }, i = -1) => JSON.stringify(h.tg.sent.at(i)!.buttons ?? []);
const typed = (expects: string, p: Record<string, unknown> = {}) => ({ dup: false, limited: false, expected: { expects, p } });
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
    if (fn === 'bot_menu') return (args.p_items as unknown[]).map((_, i) => String(i).repeat(32)) as T;
    if (fn === 'bot_receipt') return null as T;
    return {} as T;
  };
  const tg = new FakeTelegram(), quotes: unknown[][] = [], kept: unknown[] = [];
  const bot = makeBot({ db, tg, origin: 'https://piggybank.example.test', officialHandles: async () => ['piggybankcardsbot'],
    quote: async (...a) => { quotes.push(a); return QUOTE; },
    statement: async (_tg, month, fmt) => (month === '2026-11' ? { name: `piggybank-${month}.${fmt}`, bytes: new Uint8Array([1]), plain: 'a,b' } : null),
    keepFile: async (_id, f) => { kept.push(f); return f.size > 10 ? { ok: false, say: 'That file is larger than 10 MB. Send a smaller one, or a photo of it.' } : { ok: true }; } });
  return { bot, tg, calls, quotes, kept };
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

// ---------------------------------------------------------------- REQ-079
test('every command answers, and so does every button of every menu', async () => {
  const more = { home: { tier_name: 'Piglet' }, rewards: { available: 0, pending: 0, value_cents: 0, min: 2000, hold: null }, tier: { tier: 'piglet', spend_90d_cents: 0, vault_left: 99, tiers: [{ key: 'piglet', name: 'Piglet', rank: 1, rate: 1, qualify_cents: 0, price_cents: null }] },
    refer: { code: 'abc12345', bps: 50, invited: 0, active: 0, month_cents: 0, lifetime_cents: 0 }, spend: { total_cents: 0, previous_cents: 0, categories: [], merchants: [] }, concierge: { offers: [], requests: [] }, alerts: { low_cents: 0, quiet_from: null, quiet_to: null, digest: false, topics: [{ topic: 'news', on: true }] } };
  for (const c of COMMANDS) {
    const h = harness({ bot_get: reads(more), bot_do: { ok: true, frozen: 1, say: 'Frozen.' }, status_public: { components: [] } });
    await h.bot.handle(msg(`/${c.command}`));
    assert.ok(h.tg.sent.length >= 1, c.command);
    assert.doesNotMatch(texts(h).join(), /Something went wrong|did not get that|undefined|NaN/, `${c.command}: ${texts(h).join()}`);
    for (const b of h.tg.sent.flatMap((m) => m.buttons ?? []).flat()) if ('data' in b && b.data.startsWith('c:')) {
      assert.ok(b.data.length <= 64);
      const k = harness({ bot_get: reads(more), bot_do: { ok: true, say: 'Done.' }, status_public: { components: [] } });
      await k.bot.handle(press(b.data));
      assert.doesNotMatch(texts(k).join(), /Something went wrong|did not get that|undefined|NaN/, `${b.data}: ${texts(k).join()}`);
      assert.ok(k.tg.sent.length >= 1, b.data);
    }
  }
});
test('B14: a coin by its symbol or id in any case, an amount in any order people type, and a paused coin says so', async () => {
  for (const [t, a] of [['/topup btc 100', ['btc-bitcoin', 100]], ['/topup BTC-bitcoin $1,000', ['btc-bitcoin', 1000]], ['/TOPUP usdt-TRC20 250.5', ['usdt-trc20', 250.5]]] as const) {
    const h = harness({ bot_get: reads({}) });
    await h.bot.handle(msg(t));
    assert.deepEqual(h.quotes[0]?.slice(1), a, t);
    assert.match(texts(h)[0]!, /You send 104\.17 USDT on TRON[\s\S]*Rate held until \d\d:\d\d \(Toronto time\)/);
  }
  const two = harness({ bot_get: reads({}) });
  await two.bot.handle(msg('/topup usdt 100'));
  assert.match(keys(two), /usdt-trc20 100.*usdt-erc20 100/);
  assert.doesNotMatch(keys(two), /btc/);
  const only = harness({ bot_get: reads({}) });
  await only.bot.handle(msg('/topup 100'));
  assert.match(keys(only), /btc-bitcoin 100/);
  assert.doesNotMatch(keys(only), /sol-solana/);
  const paused = harness({ bot_get: reads({}) });
  await paused.bot.handle(msg('/topup sol 100'));
  assert.match(texts(paused)[0]!, /paused: back at 18:00/);
  const bad = harness({ bot_get: reads({}) });
  await bad.bot.handle(msg('/topup btc lots'));
  assert.match(texts(bad)[0]!, /I read amounts like 100/);
  assert.equal(bad.quotes.length, 0);
});
test('the last top-up is one tap away', async () => {
  const h = harness({ bot_get: reads({ topup_start: { last: { asset: 'usdt-trc20', symbol: 'USDT', network: 'TRON (TRC-20)', usd: 100 } } }) });
  await h.bot.handle(msg('/topup'));
  assert.match(keys(h), /Again: \$100\.00 with USDT TRON.*topup usdt-trc20 100/);
});
test('an amount is typed after the coin; a wrong one is asked again and never becomes a support message', async () => {
  const h = harness({ bot_get: reads({}), bot_gate: typed('topup_amount', { asset: 'btc-bitcoin' }) });
  await h.bot.handle(msg('$1,250'));
  assert.deepEqual(h.quotes[0], [ME, 'btc-bitcoin', 1250]);
  await h.bot.handle(msg('a lot'));
  assert.match(texts(h).at(-1)!, /I read amounts like/);
  assert.deepEqual(h.calls.filter((c) => c.fn === 'bot_expect').at(-1)!.args, { p_tg: ME, p_expects: 'topup_amount', p: { asset: 'btc-bitcoin' } });
  assert.ok(!h.calls.some((c) => c.fn === 'tg_inbound'));
});
test('B17: Cancel on a quote takes the quote back', async () => {
  const h = harness({ bot_get: reads({}) });
  await h.bot.handle(msg('/topup btc 100'));
  assert.deepEqual(h.calls.find((c) => c.fn === 'bot_menu')!.args.p_items, [{ op: 'quote_confirm', p: { id: QID } }, { op: 'cancel', p: { op: 'quote_cancel', p: { id: QID } } }]);
});
test('after Confirm: the address and amount to copy, a QR code, and the message is followed', async () => {
  const h = harness({ bot_callback: { ok: true, op: 'quote_confirm', quote: { ...QUOTE.quote, address: 'TTESTADDRESS0000000000000000000001', warning: 'Only send USDT on TRON.' } } });
  await h.bot.handle(press(`n:${'c'.repeat(32)}`));
  assert.match(texts(h)[0]!, /^Step 1 of 3: send 104\.17 USDT/);
  assert.deepEqual(h.tg.sent[0]!.code, ['TTESTADDRESS0000000000000000000001']);
  assert.match(keys(h), /"copy":"TTESTADDRESS0000000000000000000001".*"copy":"104\.17"/);
  assert.equal(h.tg.photos.length, 1);
  assert.deepEqual(h.calls.find((c) => c.fn === 'bot_track')!.args, { p_tg: ME, p_quote: QID, p_message: 77 });
});
test('B13: a second tap leaves the result in place; a refusal answers the button and keeps the message', async () => {
  const used = harness({ bot_callback: { ok: false, stale: true, used: true } });
  await used.bot.handle(press(`n:${'d'.repeat(32)}`));
  assert.equal(used.tg.answers[0]!.text, 'Already done.');
  assert.equal(used.tg.sent.length, 0);
  const no = harness({ bot_callback: () => { throw Object.assign(new Error('You have 2 of 2 virtual cards.'), { code: '22023' }); } });
  await no.bot.handle(press(`n:${'d'.repeat(32)}`));
  assert.equal(no.tg.answers.length, 1);
  assert.equal(no.tg.sent[0]!.text, 'You have 2 of 2 virtual cards.');
  assert.equal(no.tg.sent[0]!.edit, undefined);
});
test('B15: an account whose deposit address is not there yet is told when to come back', async () => {
  const h = harness({ bot_get: reads({}) });
  const bot = makeBot({ db: (async (fn: string, a: Record<string, unknown>) => (fn === 'bot_get' ? reads({})(a) : fn === 'bot_gate' ? { dup: false } : {})) as Db, tg: h.tg, origin: 'https://x.test', quote: async () => ({ ok: false, say: 'Your deposit address for that coin is being made. Try again in about a minute.' }), statement: async () => null, keepFile: async () => ({ ok: true }), officialHandles: async () => [] });
  await bot.handle(msg('/topup btc 100'));
  assert.match(texts(h)[0]!, /about a minute/);
});
test('B19: a card number is taken out before anything is stored, the message is deleted and the person is told', async () => {
  const h = harness();
  assert.equal(await h.bot.handle(msg('my card 4000 0000 0000 0002 does not work')), 'inbox');
  assert.deepEqual(h.tg.deleted, [{ chatId: ME, id: 1 }]);
  assert.match(texts(h)[0]!, /I removed your message[\s\S]*never needs your card number/);
  assert.ok(!JSON.stringify(h.calls).includes('0000 0002'));
  assert.match(JSON.stringify(h.calls.find((c) => c.fn === 'tg_inbound')!.args), /\[card number hidden\]/);
});
test('B18: a photo goes to the team with its words; a file too large and a voice message get an answer', async () => {
  const photo = (size: number) => { const m = msg('x'); return { ...m, message: { ...m.message, text: undefined, caption: 'the receipt', photo: [{ file_id: 'p1', file_size: size }] } }; };
  const h = harness();
  assert.equal(await h.bot.handle(photo(5)), 'inbox');
  assert.equal((h.calls.find((c) => c.fn === 'tg_inbound')!.args.p as { text: string }).text, '📎 Photo\nthe receipt');
  assert.deepEqual(h.kept, [{ file_id: 'p1', name: 'photo', size: 5 }]);
  await h.bot.handle(photo(50));
  assert.match(texts(h).at(-1)!, /larger than 10 MB.*Your words did arrive/);
  const v = msg('x');
  await h.bot.handle({ ...v, message: { ...v.message, text: undefined, voice: { file_id: 'v' } } });
  assert.match(texts(h).at(-1)!, /text, photos and PDF/);
});
test('B20: one greeting on /start, kept in the chat the team reads; a support message gets one receipt with three quick answers', async () => {
  const h = harness({ bot_start: { new: true, terms_ok: false, pin_set: false }, tg_inbound: { welcome: 'Hello from PiggyBank.' }, bot_receipt: '🛟 We have your message.' });
  await h.bot.handle(msg('/start'));
  assert.equal(h.tg.sent.length, 1);
  assert.match(texts(h)[0]!, /Hello from PiggyBank\./);
  assert.equal(h.calls.find((c) => c.fn === 'tg_note_out')!.args.p_body, texts(h)[0]);
  await h.bot.handle(msg('where is my card?'));
  assert.equal(texts(h)[1], '🛟 We have your message.');
  assert.equal(h.tg.sent[1]!.buttons!.flat().length, 3);
});
test('an answer to a case message goes to that case', async () => {
  const h = harness({ bot_case_reply: { ok: true, say: 'A person replies here.' } }), m = msg('it is solved');
  await h.bot.handle({ ...m, message: { ...m.message, reply_to_message: { text: '📋 Case PB-000123: opened' } } });
  assert.deepEqual(h.calls.find((c) => c.fn === 'bot_case_reply')!.args, { p_tg: ME, p_no: 'PB-000123', p_body: 'it is solved' });
  assert.ok(!h.calls.some((c) => c.fn === 'tg_inbound'));
});
test('B31: buttons that open the website land signed in on their own page, with one link for the whole message', async () => {
  const h = harness({ bot_get: reads({}) });
  await h.bot.handle(msg(`/t ${TX}`));
  assert.match(keys(h), new RegExp(`/account/tg\\?t=(ab){24}&to=/account/transactions/${TX}`));
  assert.equal(h.calls.filter((c) => c.fn === 'bot_web_link').length, 1);
});
test('B37, B40: a statement is any month, as PDF or CSV, and an empty month says so', async () => {
  const h = harness();
  await h.bot.handle(msg('/statement november 2026 pdf'));
  assert.equal(h.tg.documents[0]!.name, 'piggybank-2026-11.pdf');
  await h.bot.handle(msg('/statement 2026-10 csv'));
  assert.match(texts(h).at(-1)!, /Nothing happened on your card in Oct 2026/);
  await h.bot.handle(msg('/statement 2026-11'));
  assert.match(keys(h), /2026-11 pdf.*2026-11 csv/);
});
test('B39: points are counted in good English', async () => {
  const tiers = [{ key: 'piglet', name: 'Piglet', rank: 1, rate: 1, qualify_cents: 0, price_cents: null }, { key: 'truffle', name: 'Truffle', rank: 2, rate: 1.5, qualify_cents: 500000, price_cents: 9900 }];
  const h = harness({ bot_get: reads({ tier: { tier: 'piglet', spend_90d_cents: 0, vault_left: 100, tiers } }) });
  await h.bot.handle(msg('/tier'));
  assert.match(texts(h)[0]!, /Piglet · 1 point per dollar/);
  await h.bot.handle(press('c:/buytier truffle'));
  assert.deepEqual(h.calls.find((c) => c.fn === 'bot_prepare')!.args, { p_tg: ME, p_op: 'tier_buy', p: { tier: 'truffle' } });
});
test('B50: single-use only where the tier has it; a pause shows its end and a way to end it; lost lists payments to check', async () => {
  const h = harness({ bot_get: reads({ cards: { ...CARDS, pause_until: '2099-01-01T15:00:00Z' } }), bot_do: { ok: true, frozen: 2, say: '🧊 2 cards frozen as lost.' } });
  await h.bot.handle(msg('/newcard'));
  assert.doesNotMatch(keys(h), /Single-use/);
  await h.bot.handle(msg('/pause'));
  assert.match(texts(h)[1]!, /paused until Jan/);
  assert.match(keys(h), /End the pause/);
  await h.bot.handle(msg('/lost'));
  assert.match(texts(h)[2]!, /\$42\.18 Test Shop/);
  assert.match(keys(h), /Gone: end Main card/);
});
test('freeze asks which card when there are more, and freezes at once when there is one', async () => {
  const two = harness({ bot_get: reads({}) });
  await two.bot.handle(msg('/freeze'));
  assert.match(keys(two), /All 2 cards now.*Main card.*Trips/);
  assert.ok(!two.calls.some((c) => c.fn === 'bot_do'));
  const one = harness({ bot_get: reads({ cards: { ...CARDS, cards: [card()] } }), bot_do: { ok: true, say: '🧊 Card frozen.' } });
  await one.bot.handle(msg('/freeze'));
  assert.equal(one.calls.find((c) => c.fn === 'bot_do')!.args.p_op, 'card_freeze');
});
test('a card: state in plain words, limits typed in dollars, a name', async () => {
  const h = harness({ bot_get: reads({ cards: { ...CARDS, cards: [card({ status: 'frozen', frozen_by: 'admin' })] } }) });
  await h.bot.handle(press(`c:/card ${CARD}`));
  assert.match(texts(h)[0]!, /frozen by PiggyBank/);
  assert.doesNotMatch(keys(h), /Unfreeze/);
  const l = harness({ bot_get: reads({}), bot_do: { ok: true }, bot_gate: typed('card_limit', { card: CARD, which: 'per_tx_usd' }) });
  await l.bot.handle(msg('$200'));
  assert.deepEqual(l.calls.find((c) => c.fn === 'bot_do')!.args.p, { card: CARD, per_tx_usd: 200, daily_usd: 300, monthly_usd: null });
  const n = harness({ bot_get: reads({}), bot_gate: typed('card_name', { card: CARD }) });
  await n.bot.handle(msg('Groceries'));
  assert.deepEqual(n.calls.find((c) => c.fn === 'bot_do')!.args.p, { card: CARD, nickname: 'Groceries' });
});
test('a dispute: reason, words, a summary, then one tap', async () => {
  const h = harness({ bot_get: reads({}), bot_gate: typed('dispute_details', { tx: TX, reason: 1 }) });
  await h.bot.handle(msg('It never came.'));
  assert.match(texts(h)[0]!, /Dispute \$42\.18 at Test Shop\?[\s\S]*never arrived[\s\S]*It never came\./);
  assert.deepEqual((h.calls.find((c) => c.fn === 'bot_menu')!.args.p_items as unknown[])[0], { op: 'dispute_open', p: { tx: TX, reason: 'not_received', details: 'It never came.' } });
});
test('points: amounts, a confirm, and an undo that stays for ten minutes', async () => {
  const h = harness({ bot_get: reads({ rewards: { available: 12000, pending: 0, value_cents: 6000, min: 2000, point_cents: 0.5, hold: null } }), bot_callback: { ok: true, op: 'redeem', id: 'r1', say: '✅ Redeemed.' } });
  await h.bot.handle(msg('/rewards'));
  assert.match(keys(h), /2,000 → \$10\.00.*redeem 2000.*All → \$60\.00/);
  await h.bot.handle(press(`n:${'c'.repeat(32)}`));
  assert.deepEqual(h.calls.filter((c) => c.fn === 'bot_menu').at(-1)!.args.p_items, [{ op: 'redeem_undo', p: { id: 'r1' } }]);
  assert.match(keys(h), /Undo/);
});
test('concierge: the price, points that count for more, and both ways to pay through Confirm', async () => {
  const c = { offers: [{ id: CARD, title: 'Lounge', summary: 'A pass.', business: 'Bot Tours' }], points: 5000, min: 2000, x: 1.25, point_cents: 0.5, balance_cents: 9000, requests: [{ id: TX, status: 'quoted', offer: 'Lounge', amount: 20, expires_at: '2099-01-01T00:00:00Z', created_at: '2026-11-20T10:00:00Z' }] };
  const h = harness({ bot_get: reads({ concierge: c }) });
  await h.bot.handle(msg('/concierge'));
  assert.match(keys(h), /See the price: Lounge/);
  await h.bot.handle(press(`c:/cg ${TX}`));
  assert.match(texts(h)[1]!, /3,200 of them cover \$20\.00/);
  await h.bot.handle(press(`c:/cgp ${TX} p`));
  assert.deepEqual(h.calls.find((x) => x.fn === 'bot_prepare')!.args, { p_tg: ME, p_op: 'concierge_pay', p: { id: TX, points: 3200 } });
});
test('a fault of ours carries a reference and is written down; a refusal is said as it is', async () => {
  const h = harness({ bot_get: () => { throw Object.assign(new Error('relation pb.x does not exist'), { code: '42P01' }); } });
  await h.bot.handle(msg('/balance'));
  const ref = /reference ([0-9A-F]{6})/.exec(texts(h)[0]!)?.[1];
  assert.ok(ref && !texts(h)[0]!.includes('relation'));
  assert.match(JSON.stringify(h.calls.find((c) => c.fn === 'site_error_log')!.args), new RegExp(`Bot ${ref}: 42P01`));
});
test('groups: a known group stays, the guard deletes and warns, admins are left alone, and only they give commands', async () => {
  const g = (o: Record<string, unknown>) => ({ update_id: Math.floor(Math.random() * 1e9), message: { message_id: 5, chat: { id: -100, type: 'supergroup', title: 'G' }, from: { id: 9, first_name: 'Kim' }, ...o } });
  const h = harness({ bot_group: { known: true, guard: true, why: 'link' }, bot_group_act: { delete: true, say: 'Kim: links wait a day. Warning 1 of 3.' }, bot_group_cmd: { mute: 60, say: 'Kim is muted for 60 minutes.' } });
  await h.bot.handle(g({ text: 'https://x.example.test' }));
  assert.deepEqual(h.tg.deleted, [{ chatId: -100, id: 5 }]);
  assert.deepEqual(h.tg.left, []);
  await h.bot.handle(g({ text: '/mute', reply_to_message: { from: { id: 12, first_name: 'Bad' } } }));
  assert.equal(h.tg.muted.length, 0);
  h.tg.admins.add(9);
  await h.bot.handle(g({ text: 'https://x.example.test' }));
  assert.equal(h.tg.deleted.length, 1);
  await h.bot.handle(g({ text: '/mute@piggybankcardsbot 60', reply_to_message: { from: { id: 12, first_name: 'Bad' } } }));
  assert.deepEqual(h.tg.muted, [{ chatId: -100, user: 12, minutes: 60 }]);
});
test('waiting for the terms comes with the button that opens them', async () => {
  const h = harness({ bot_get: reads({}), bot_do: () => { throw Object.assign(new Error('Accept the terms first.'), { code: '42501' }); } });
  await h.bot.handle(msg('/pause 3'));
  assert.match(keys(h), /Set up my account.*account\/tg/);
});
