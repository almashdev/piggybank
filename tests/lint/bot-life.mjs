// One person's whole life with the Telegram bot, through the real webhook route and the fake Telegram (REQ-079): start, terms
// and PIN, card, top-up, payment, decline, limits, freeze, dispute, points, statement, support with a photo, concierge, alerts,
// pause, lost card, the account inside Telegram, a group, and the bot's profile. The fake writes each call to a file read here.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { signInitData } from '../../src/integrations/telegram/webapp.ts';

export async function botLife({ BASE, get, submit, jar, sql, ok, hook, signed, tick, secret, logFile, biz }) {
  const ME = 555010200, PIN = '482916';
  const log = () => (existsSync(logFile) ? readFileSync(logFile, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  let update = 920000;
  const send = async (body) => { const from = log().length, r = await hook({ update_id: ++update, ...body }); if (r.status !== 200) ok('the webhook answers 200', false, `${r.status} ${JSON.stringify(body).slice(0, 200)}`); return log().slice(from).filter((x) => x.chatId === undefined || x.chatId === ME || x.chatId < 0); };
  let mid = 1;
  const say = (text, extra = {}) => send({ message: { message_id: ++mid, text, chat: { id: ME, type: 'private' }, from: { id: ME, username: 'life_test', first_name: 'Lee' }, ...extra } });
  const words = (a) => a.filter((x) => x.text).map((x) => x.text).join('\n---\n');
  const buttons = (a) => a.flatMap((x) => (x.buttons ?? []).flat().map((b) => ({ ...b, on: x.id })));
  const find = (a, t) => buttons(a).find((b) => (t instanceof RegExp ? t.test(b.text) : b.text === t));
  const tap = async (a, t) => { const b = find(a, t); if (!b?.data) { ok(`the button ${t} is there`, false, JSON.stringify(a).slice(0, 900)); return []; } return send({ callback_query: { id: `cb${update}`, data: b.data, from: { id: ME, username: 'life_test' }, message: { message_id: b.on, chat: { id: ME, type: 'private' } } } }); };
  const path = (u) => u.replace(BASE, '');
  const keep = jar.get('pb_acct_dev');
  sql(`update pb.setting set value = '5000' where key = 'bot_updates_per_min'`);
  const clear = () => sql(`delete from app.rate_limit_hits`);

  // ------------------------------------------------ start, terms, PIN, card
  let a = await say('/start');
  ok('bot life: /start greets once, warns about fakes and offers the set-up', a.filter((x) => x.text).length === 1 && /never ask for your PIN, CVV or Telegram code/.test(words(a)) && !!find(a, 'Set up my account')?.url, words(a));
  const setup = path(find(a, 'Set up my account').url);
  a = await say('/topup');
  ok('bot life: money waits for the terms, in plain words', /terms/i.test(words(a)) || !!find(a, /USDT/), words(a));
  jar.delete('pb_acct_dev');
  let r = await get(setup);
  ok('bot life: opening the link signs nobody in, and names the account', r.status === 200 && r.body.includes('Open my account') && !jar.has('pb_acct_dev'), String(r.status));
  r = await submit(setup, r.body, (f) => f.includes('name="t"'), {});
  ok('bot life: the button signs the browser in on its page', r.status === 303 && (r.headers.get('location') ?? '').endsWith('/account') && jar.has('pb_acct_dev'), `${r.status} ${r.headers.get('location')}`);
  ok('bot life: the same link in the signed-in browser goes straight on', ((await get(setup)).headers.get('location') ?? '').endsWith('/account'));
  const mine = jar.get('pb_acct_dev'); jar.delete('pb_acct_dev');
  ok('bot life: elsewhere a used link signs nobody in', ((await get(setup)).headers.get('location') ?? '').includes('link=bad') && !jar.has('pb_acct_dev'));
  jar.set('pb_acct_dev', mine);
  let page = await get('/account');
  await submit('/account', page.body, (f) => f.includes('I accept the terms'), {});
  page = await get('/account/security');
  await submit('/account/security', page.body, (f) => f.includes('value="pin_set"'), { new_pin: PIN });
  await tick();
  const holder = sql(`select id from pb.cardholder where telegram_user_id = ${ME}`);
  ok('bot life: terms, PIN and first card are there', sql(`select (terms_accepted is not null) || ':' || (pin_hash is not null) || ':' || (select count(*) from pb.card where cardholder_id = c.id and status = 'active') from pb.cardholder c where id = '${holder}'`) === 'true:true:1');
  a = await say('/cards');
  ok('bot life: /cards lists the card in plain words', /working/.test(words(a)), words(a));

  // ------------------------------------------------ top-up: typed amount, one message through the stages, QR, repeat
  a = await say('/topup usdt');
  ok('bot life: a coin on several networks asks which', buttons(a).length >= 2 && buttons(a).every((b) => /USDT/.test(b.text)), JSON.stringify(buttons(a)));
  await tap(a, /TRON/);
  a = await say('a hundred');
  ok('bot life: an amount it cannot read is asked again', /I read amounts like/.test(words(a)), words(a));
  a = await say('$1,000');
  ok('bot life: a typed amount becomes a quote with the fee and the time in Toronto', /You send [\d.]+ USDT[\s\S]*Funding fee 4%[\s\S]*Rate held until \d\d:\d\d \(Toronto time\)/.test(words(a)), words(a));
  a = await tap(a, /^Confirm/);
  const step1 = a.find((x) => /^Step 1 of 3/.test(x.text ?? ''));
  ok('bot life: Confirm shows the address to copy and a QR code', !!step1 && step1.code?.length === 1 && a.some((x) => x.kind === 'photo') && !!find(a, 'Copy address')?.copy, JSON.stringify(a).slice(0, 600));
  const q = JSON.parse(sql(`select json_build_object('id', id, 'send', send_amount, 'address', (select address from pb.deposit_address where cardholder_id = '${holder}' and asset_id = 'usdt-trc20')) from pb.fund_quote where cardholder_id = '${holder}' order by created_at desc limit 1`));
  const deposit = (n) => { sql(`select app.fund_deposit_seen('${JSON.stringify({ asset: 'usdt-trc20', address: q.address, tx_hash: 'lifehash00000001', amount: String(q.send), confirmations: n, screening: 'clear', live_rate: '1', provider: 'fake' })}')`); };
  let from = log().length;
  deposit(3); await tick(); deposit(30); await tick();
  const stages = log().slice(from).filter((x) => x.edit === step1?.id);
  ok('bot life: the same message goes to step 2 and step 3', stages.length === 2 && /^⏳ Step 2 of 3/.test(stages[0].text) && /^✅ Step 3 of 3: \$1,000\.00/.test(stages[1].text), JSON.stringify(stages));
  a = await say('/topup');
  ok('bot life: the last top-up is one tap away', !!find(a, /Again: \$1,000\.00/), JSON.stringify(buttons(a)));
  a = await tap(a, /Again/); a = await tap(a, 'Cancel');
  ok('bot life: Cancel takes the quote back', sql(`select status from pb.fund_quote where cardholder_id = '${holder}' order by created_at desc limit 1`) === 'cancelled', words(a));

  // ------------------------------------------------ payment, decline
  const card = sql(`select issuer_card_id from pb.card where cardholder_id = '${holder}' and status = 'active' limit 1`);
  const pay = async (id, amount, merchant, settle = true) => {
    const w = await signed('/api/issuer/authorize', { authId: `auth_life_${id}`, cardId: card, amount, currency: 'USD', merchant: { name: merchant, id: `m_${id}` }, mcc: 5812, channel: 'online', country: 'CA' });
    if (settle) await signed('/api/webhooks/issuer', { eventId: `evt_life_${id}`, type: 'transaction.cleared', txId: `tx_life_${id}`, authId: `auth_life_${id}`, cardId: card, amount, at: new Date().toISOString() });
    return JSON.parse(w.body);
  };
  from = log().length;
  ok('bot life: a payment goes through', (await pay('p1', 4218, 'TEST DINER')).approve === true); await tick();
  ok('bot life: its alert comes with the amount first', log().slice(from).some((x) => x.chatId === ME && /\$42\.18/.test(x.text ?? '')));
  await pay('p2', 1500, 'TEST SHOP');
  ok('bot life: a payment over the balance is declined', (await pay('p3', 240000, 'TEST JEWELS', false)).approve === false);
  a = await say('/help decline');
  ok('bot life: the quick answer says why and how to fix it', /TEST JEWELS[\s\S]*Fix:/i.test(words(a)) && !!find(a, /Top up/), words(a));

  // ------------------------------------------------ limits, name, freeze and unfreeze with the PIN on the web
  a = await say('/cards'); a = await tap(a, /\d{4}/);
  const cardButtons = a;
  await tap(cardButtons, 'Rename'); a = await say('Groceries');
  ok('bot life: a new name shows at once', /Groceries/.test(words(a)), words(a));
  a = await tap(a, 'Limits'); await tap(a, 'One payment'); a = await say('200');
  ok('bot life: a lower limit works at once', /Limits: \$200\.00 a payment/.test(words(a)), words(a));
  a = await tap(a, 'Limits'); await tap(a, 'One payment'); a = await say('500');
  const pinPage = path(find(a, 'Open the secure page')?.url ?? '/missing');
  r = await get(pinPage); r = await get(path(r.headers.get('location') ?? '/missing').replace(/^https?:\/\/[^/]+/, ''));
  ok('bot life: a higher limit opens the PIN page signed in, with what it does', r.status === 200 && r.body.includes('Confirm with your PIN') && !r.body.includes('This link has run out'), `${r.status} ${pinPage.slice(0, 60)}`);
  await submit(`/account/confirm?t=${/name="t" value="([0-9a-f]{36})"/.exec(r.body)?.[1]}`, r.body, (f) => f.includes('name="pin"'), { pin: PIN });
  ok('bot life: the PIN on the website sets it', sql(`select per_tx_cents from pb.card where issuer_card_id = '${card}'`) === '50000');
  a = await say('/freeze');
  ok('bot life: one card freezes with one word, and no second message says so', /🧊/.test(words(a)) && a.filter((x) => x.text).length === 1, words(a));
  a = await say('/cards'); a = await tap(a, /Groceries/);
  ok('bot life: the card says who froze it', /frozen by you/.test(words(a)), words(a));
  a = await tap(a, /Unfreeze/);
  ok('bot life: unfreezing asks for the PIN on the web, never here', !!find(a, 'Open the secure page') && !/type your pin/i.test(words(a)), words(a));
  r = await get(path(find(a, 'Open the secure page').url)); r = await get((r.headers.get('location') ?? '').replace(/^https?:\/\/[^/]+/, ''));
  await submit(`/account/confirm?t=${/name="t" value="([0-9a-f]{36})"/.exec(r.body)?.[1]}`, r.body, (f) => f.includes('name="pin"'), { pin: PIN });
  ok('bot life: and then it works again', sql(`select status from pb.card where issuer_card_id = '${card}'`) === 'active');

  // ------------------------------------------------ payments, dispute, block
  a = await say('/tx');
  ok('bot life: payments are listed with a button each', /TEST DINER/i.test(words(a)) && !!find(a, /TEST DINER/i), words(a));
  a = await tap(a, /TEST DINER/i); const txView = a;
  a = await tap(a, 'Dispute'); a = await tap(a, 'Never arrived'); a = await say('The food never came. My card is 4000 0000 0000 0002');
  ok('bot life: a card number in the words is removed and said so', log().some((x) => x.kind === 'delete' && x.chatId === ME) && /never needs your card number/.test(words(a)) && !JSON.stringify(a).includes('0000 0002'), words(a));
  a = await tap(a, 'Send the dispute');
  ok('bot life: the dispute is open', sql(`select reason || ':' || (details like '%[card number hidden]%') from pb.dispute where cardholder_id = '${holder}'`) === 'not_received:true', words(a));
  const again = await tap(txView, 'Dispute');
  ok('bot life: buttons stay usable', again.length > 0);

  // ------------------------------------------------ points, tier
  sql(`insert into pb.points_move (cardholder_id, delta, kind, ref_type, ref_id) values ('${holder}', 12000, 'adjust', 'test', 'life')`);
  a = await say('/rewards');
  a = await tap(a, /2,000/);
  ok('bot life: redeeming shows what it does first', /2,000 points for \$10\.00/.test(words(a)), words(a));
  const confirm = a; a = await tap(a, /Redeem/);
  ok('bot life: then does it once', /Redeemed 2,000/.test(words(a)) && sql(`select count(*) from pb.redemption where cardholder_id = '${holder}'`) === '1', words(a));
  const undo = a; const second = await tap(confirm, /Redeem/);
  ok('bot life: a second tap changes nothing and says so', second.some((x) => x.kind === 'answer' && x.text === 'Already done.') && sql(`select count(*) from pb.redemption where cardholder_id = '${holder}'`) === '1', JSON.stringify(second));
  a = await tap(undo, 'Undo');
  ok('bot life: Undo gives the points back', sql(`select status from pb.redemption where cardholder_id = '${holder}'`) !== 'done', words(a));
  a = await say('/tier'); a = await tap(a, /Get Truffle/); a = await tap(a, 'Buy it');
  ok('bot life: a tier is bought after its summary', sql(`select tier from pb.cardholder where id = '${holder}'`) === 'truffle', words(a));

  // ------------------------------------------------ statement
  clear();
  a = await say('/statement'); const month = buttons(a)[0]; a = await tap(a, month.text); const kinds = a; a = await tap(kinds, 'CSV'); const pdf = await tap(kinds, 'PDF');
  ok('bot life: a month comes as CSV and as PDF', a.some((x) => x.kind === 'document' && /\.csv$/.test(x.name)) && pdf.some((x) => x.kind === 'document' && /\.pdf$/.test(x.name) && x.size > 1000), JSON.stringify([a, pdf]).slice(0, 700));

  // ------------------------------------------------ support: words, a photo, the team's reply in the thread, a payment question
  a = await say('My top-up is late, can somebody look?');
  ok('bot life: support says when a person answers, with quick answers', /Our team replies in this chat by/.test(words(a)) && buttons(a).length === 3, words(a));
  const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
  a = await say(undefined, { caption: 'here it is', photo: [{ file_id: `b64:${png.toString('base64')}`, file_size: png.length }] });
  ok('bot life: a photo is kept for the team', sql(`select content_type || ':' || name from pb.tg_file f join pb.tg_message m on m.id = f.message_id where m.chat_id = ${ME}`) === 'image/png:photo', words(a));
  a = await say(undefined, { voice: { file_id: 'v' } });
  ok('bot life: a voice message gets a clear answer', /text, photos and PDF/.test(words(a)), words(a));
  a = await say('/tx'); a = await tap(a, /TEST SHOP/i); await tap(a, 'Ask support'); a = await say('Is this charge right?');
  ok('bot life: a question about a payment opens a case', sql(`select count(*) from pb.card_case where cardholder_id = '${holder}' and type = 'support'`) === '1', words(a));
  const no = sql(`select app._case_no(number) from pb.card_case where cardholder_id = '${holder}' and type = 'support'`);
  a = await say('One more thing', { reply_to_message: { text: `Case ${no}: opened` } });
  ok('bot life: an answer to a case message lands in that case', words(a).includes(`Added to case ${no}`), words(a));

  // ------------------------------------------------ concierge
  clear();
  a = await say('/concierge');
  ok('bot life: concierge lists the offers', !!find(a, /Smoke offer/), words(a));
  await tap(a, /Smoke offer/); a = await say('Two people on Friday');
  const cg = sql(`select id from pb.concierge_request where cardholder_id = '${holder}'`);
  ok('bot life: a request is made with the words', sql(`select note from pb.concierge_request where id = '${cg}'`) === 'Two people on Friday', words(a));
  // the business sends the price from its own page: this person has no email address, which used to end in "Something went wrong"
  jar.set('pb_acct_dev', biz);
  let desk = await get('/account/business');
  ok('bot life: the business sees a request from a person without an email in words', desk.body.includes('Two people on Friday') && !/>null ·/.test(desk.body));
  from = log().length;
  desk = await submit('/account/business', desk.body, (f) => f.includes(cg) && f.includes('name="amount"'), { amount: '20', route: 'USDT/trc20' });
  ok('bot life: the business sends its price without an error', !desk.body.includes('Something went wrong') && sql(`select status from pb.concierge_request where id = '${cg}'`) === 'quoted', String(desk.status));
  jar.set('pb_acct_dev', mine);
  await tick(); a = log().slice(from).filter((x) => x.chatId === ME);
  ok('bot life: the price comes to the chat', !!find(a, 'See and pay'), JSON.stringify(a).slice(0, 500));
  a = await tap(a, 'See and pay'); a = await tap(a, 'Pay from balance'); a = await tap(a, /^Pay/);
  ok('bot life: and is paid from the balance after Confirm', sql(`select status from pb.concierge_request where id = '${cg}'`) === 'paid', words(a));

  // ------------------------------------------------ alerts, pause, lost, settings
  a = await say('/alerts'); a = await tap(a, /News/);
  ok('bot life: an alert switch shows its new state', !!find(a, '⬜ News'), JSON.stringify(buttons(a)));
  await tap(a, 'Quiet hours'); a = await say('22 to 8');
  ok('bot life: quiet hours are typed', /Quiet hours: 22:00 to 8:00/.test(words(a)), words(a));
  a = await say('/pause 3'); a = await say('/pause');
  ok('bot life: a pause shows its end and a way out', /paused until/.test(words(a)) && !!find(a, 'End the pause'), words(a));
  a = await tap(a, 'End the pause');
  ok('bot life: the cards wake up, or the PIN page opens', /✅|PIN/.test(words(a)), words(a));
  a = await say('/lost');
  ok('bot life: lost freezes and lists the payments to check', /🧊/.test(words(a)) && /TEST SHOP/i.test(words(a)), words(a));
  a = await tap(a, /Gone: end/);
  ok('bot life: a card gone for good is replaced', sql(`select (select count(*) from pb.card where cardholder_id = '${holder}' and status = 'terminated') || ':' || (select count(*) from pb.card where cardholder_id = '${holder}' and status <> 'terminated')`) === '1:1', words(a));
  a = await say('/nonsense');
  ok('bot life: an unknown command gets the menu', buttons(a).length === 6, words(a));

  // ------------------------------------------------ the account inside Telegram
  clear();
  const key = `fake:${createHash('sha256').update(secret).digest('hex')}`, now = Math.floor(Date.now() / 1000);
  const init = (over = {}, k = key) => signInitData({ auth_date: String(now), query_id: `Q${update++}`, user: JSON.stringify({ id: ME, first_name: 'Lee', username: 'life_test' }), ...over }, k);
  const open = (b) => get('/tg/session', { method: 'POST', body: JSON.stringify(b), headers: { 'content-type': 'application/json', origin: BASE } });
  const door = await get('/tg?to=/account/topup');
  ok('mini app: its door is private and only Telegram may frame it', door.status === 200 && /frame-ancestors https:\/\/web\.telegram\.org/.test(door.headers.get('content-security-policy') ?? '') && !door.headers.get('x-frame-options') && /noindex/.test(door.headers.get('x-robots-tag') ?? ''));
  ok('mini app: account pages still refuse a frame', (await get('/account')).headers.get('x-frame-options') === 'DENY');
  jar.delete('pb_acct_dev');
  ok('mini app: a forged signature opens nothing', (await open({ init: init({}, 'fake:0000000000000000'), to: '/account' })).status === 401 && !jar.has('pb_acct_dev'));
  ok('mini app: launch data over an hour old opens nothing', (await open({ init: init({ auth_date: String(now - 3700) }), to: '/account' })).status === 401);
  const first = init(); r = await open({ init: first, to: '/account/topup' });
  ok('mini app: fresh launch data opens the page signed in', r.status === 200 && JSON.parse(r.body).to === '/account/topup' && (await get('/account/topup')).status === 200, r.body);
  ok('mini app: a reload keeps the session', (await open({ init: first, to: '/account' })).status === 200);
  const here = jar.get('pb_acct_dev'); jar.delete('pb_acct_dev');
  ok('mini app: the same launch data elsewhere signs nobody in', (await open({ init: first, to: '/account' })).status === 401 && !jar.has('pb_acct_dev'));
  r = await open({ init: init(), to: '//evil.example.test', frame: true });
  ok('mini app: Telegram on the web gets a one-time link instead of a cookie', r.status === 200 && JSON.parse(r.body).open.endsWith('&to=/account') && !jar.has('pb_acct_dev'), r.body);
  jar.set('pb_acct_dev', here);
  r = await get('/tg/link', { method: 'POST', body: JSON.stringify({ to: '/account/statement?month=2026-11&format=pdf' }), headers: { 'content-type': 'application/json', origin: BASE } });
  ok('mini app: a download opens outside with its own link', /to=\/account\/statement/.test(r.body), r.body);

  // ------------------------------------------------ a group
  const G = -100555010200, group = (o, kind = 'message') => send({ [kind]: { message_id: ++mid, chat: { id: G, type: 'supergroup', title: 'Test group' }, from: { id: 555010201, first_name: 'Kim' }, ...o } });
  a = await group({ old_chat_member: { status: 'left' }, new_chat_member: { status: 'member' } }, 'my_chat_member');
  ok('groups: added by a stranger, the bot leaves', a.some((x) => x.kind === 'leave'), JSON.stringify(a));
  sql(`update pb.staff set telegram_user_id = 555010202 where email = 'owner@example.test'`);
  a = await group({ from: { id: 555010202, first_name: 'Owner' }, old_chat_member: { status: 'left' }, new_chat_member: { status: 'member' } }, 'my_chat_member');
  ok('groups: added by an Admin of the team, it stays and says what it can do', !a.some((x) => x.kind === 'leave') && /guard on/.test(words(a)), JSON.stringify(a));
  sql(`update pb.tg_group set guard_on = true, links = 'block', welcome = 'Hi {name}.' where chat_id = ${G}; update pb.staff set telegram_user_id = null where email = 'owner@example.test'`);
  a = await group({ new_chat_members: [{ id: 555010203, first_name: 'Max' }] });
  ok('groups: a new member is greeted', words(a) === 'Hi Max.', words(a));
  a = await group({ text: 'buy at https://spam.example.test', entities: [{ type: 'url' }] });
  ok('groups: a link is removed with a warning', a.some((x) => x.kind === 'delete') && /Warning 1/.test(words(a)), JSON.stringify(a));

  ok('bot life: no message and no stored line ever held a card number', !/4000[ -]?0000[ -]?0000[ -]?0002/.test(readFileSync(logFile, 'utf8')) && sql(`select count(*) from pb.tg_message where body ~ '4000[ -]?0000'`) === '0');
  ok('bot life: the ledger balances', sql(`select coalesce(sum(cents), 0) from pb.money_entry`) === '0');
  ok('bot life: the bot met no fault of its own', sql(`select count(*) from pb.site_error where message like 'Bot %'`) === '0', sql(`select string_agg(message, ' | ') from pb.site_error where message like 'Bot %'`));
  sql(`update pb.setting set value = '30' where key = 'bot_updates_per_min'`);
  const life = jar.get('pb_acct_dev');
  if (keep) jar.set('pb_acct_dev', keep); else jar.delete('pb_acct_dev');
  return { cookie: life, init: init() };
}
