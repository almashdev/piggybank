// The account pages in the smoke run (REQ-078). accountFlows drives the real forms with no browser; accountLayout opens every
// account page at 320, 375, 768 and 1440 px and reads it with auditLayout. Both get the smoke run's own helpers.
import { existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { auditLayout } from './layout-audit.mjs';
import { selfTestLayout } from './layout-audit.selftest.mjs';

const PIN = '482915', EMAIL = 'rich@example.test';
export const ACCOUNT_PAGES = ['', '/cards', '/cards/physical', '/topup', '/transactions', '/spending', '/subscriptions', '/cases', '/rewards', '/tier', '/referral', '/concierge', '/settings', '/security', '/updates', '/more', '/business'];

/** One person with a bit of everything, made through the real forms, webhooks and the tick. Returns their session and ids. */
export async function accountFlows({ ok, get, submit, sql, jar, signed, tick, session, BASE, strangerJar }) {
  jar.delete('pb_acct_dev');
  ok('the sign-in page links to the recovery page (B44)', (await get('/account/sign-in')).body.includes('href="/account/recover"'));
  // a session of its own: the sign-in form is tested above, and one address may ask for only a few links in a row
  sql(`insert into pb.cardholder (email, is_test) values ('${EMAIL}', true); insert into pb.cardholder_session (cardholder_id, expires_at) select id, now() + interval '1 day' from pb.cardholder where email = '${EMAIL}'`);
  jar.set('pb_acct_dev', session(sql(`select s.id from pb.cardholder_session s join pb.cardholder c on c.id = s.cardholder_id where c.email = '${EMAIL}'`)));
  let p = await get('/account');
  await submit('/account', p.body, (x) => x.includes('I accept the terms'), {});
  const id = sql(`select id from pb.cardholder where email = '${EMAIL}'`);
  // B6: a quote straight after the terms, before the minute tick has run
  p = await get('/account/topup');
  let x = await submit('/account/topup', p.body, (f) => f.includes('id="asset"'), { asset: 'usdt-trc20', mode: 'target_usd', amount: '100' });
  ok('a quote works straight after the terms, with no wait for the tick', sql(`select count(*) from pb.fund_quote where cardholder_id = '${id}'`) === '1', (/class="alert"[^>]*>([^<]*)/.exec(x.body) ?? [])[1] ?? String(x.status));
  p = await get('/account/topup');
  ok('the countdown is drawn by the browser only, so the page never changes under the person (B29)', !/>\s*(14|15):\d\d\s*(left)?</.test(p.body));
  await submit('/account/topup', p.body, (f) => f.includes('data-guide="topup-confirm"') || f.includes('Confirm ·'), {});
  ok('the confirmed quote shows an address', sql(`select status from pb.fund_quote where cardholder_id = '${id}'`) === 'confirmed' && (await get('/account/topup')).body.includes('Copy'));

  sql(`update pb.cardholder set pin_hash = public.crypt('${PIN}', public.gen_salt('bf', 4)), pin_set_at = now(), created_at = now() - interval '200 days' where id = '${id}'`);
  sql(`select app.fund_deposit_seen(jsonb_build_object('asset', 'usdt-trc20', 'address', (select address from pb.deposit_address where cardholder_id = '${id}' limit 1), 'tx_hash', 'richhash0001', 'amount', '900', 'confirmations', 30, 'screening', 'clear', 'live_rate', '1', 'provider', 'fake'))`);
  const card = sql(`select issuer_card_id from pb.card where cardholder_id = '${id}' and status = 'active' order by created_at limit 1`), cardId = sql(`select id from pb.card where issuer_card_id = '${card}'`);
  ok('the first card is made at the issuer without the tick', !!card);
  const pay = async (n, amount, name, mid, mcc, clear = true) => {
    const w = await signed('/api/issuer/authorize', { authId: `rich_a${n}`, cardId: card, amount, currency: 'USD', merchant: { name, id: mid }, mcc, channel: 'ecom', country: 'US' });
    if (clear) await signed('/api/webhooks/issuer', { eventId: `rich_e${n}`, type: 'transaction.cleared', txId: `rich_t${n}`, authId: `rich_a${n}`, cardId: card, amount, at: new Date().toISOString() });
    return JSON.parse(w.body);
  };
  const DAYS = [[1, 1599, 'NORTH FILMS', 'm_films', 5815, 61], [2, 1599, 'NORTH FILMS', 'm_films', 5815, 31], [3, 1799, 'NORTH FILMS', 'm_films', 5815, 1], [4, 4210, 'CORNER GROCER AND BAKERY', 'm_groc', 5411, 33], [5, 6325, 'CORNER GROCER AND BAKERY', 'm_groc', 5411, 2],
    [6, 2890, 'HARBOUR TRANSIT', 'm_transit', 4111, 3], [7, 5120, 'LAKESIDE KITCHEN', 'm_kitchen', 5812, 2], [8, 8999, 'EXAMPLE OUTDOOR SUPPLY CO', 'm_out', 5941, 35]];
  for (const [n, a, name, mid, mcc] of DAYS) await pay(n, a, name, mid, mcc);
  sql(DAYS.map(([n, , , , , d]) => `update pb.card_tx set auth_at = now() - interval '${d} days', settled_at = now() - interval '${d} days' where auth_id = 'rich_a${n}';`).join('\n'));
  await pay(9, 1250, 'CITY PARKING', 'm_park', 7523, false);
  const big = await pay(10, 9999900, 'BIG SCREEN SHOP', 'm_big', 5732, false);
  ok('a payment above the balance is declined', big.approve === false);

  // the pages with content
  p = await get('/account/subscriptions');
  ok('a monthly payment shows as a subscription, with its new price', p.body.includes('NORTH FILMS') && p.body.includes('$17.99') && p.body.includes('$15.99'), String(p.status));
  p = await get('/account/spending');
  ok('spending shows the kinds of shop and the fees paid this year', p.status === 200 && p.body.includes('Groceries') && /[Ff]ees/.test(p.body));
  ok('last month can be chosen', (await get(`/account/spending?month=${sql(`select to_char(now() - interval '1 month', 'YYYY-MM')`)}`)).status === 200);
  p = await get('/account/transactions?q=NORTH&status=settled');
  ok('a search keeps to its shop', p.body.includes('NORTH FILMS') && !p.body.includes('HARBOUR TRANSIT'));
  sql(`insert into pb.card_tx (cardholder_id, card_id, kind, status, amount_cents, currency, merchant_name, auth_at) select '${id}', '${cardId}', 'purchase', 'declined', 100, 'USD', 'PAGE TEST SHOP', now() - interval '100 days' from generate_series(1, 55)`);
  p = await get('/account/transactions?q=PAGE+TEST&status=declined');
  ok('the next page keeps the filters (B28)', /href="\?q=PAGE\+TEST&amp;status=declined&amp;page=2"/.test(p.body));
  sql(`delete from pb.card_tx where merchant_name = 'PAGE TEST SHOP'`);

  // a declined payment: blocks by kind, allow once with the PIN, in plain words
  p = await get('/account/cards');
  await submit('/account/cards', p.body, (f) => f.includes('value="card_category"') && f.includes('<select'), { category: 'Groceries' });
  const blocked = await pay(11, 3000, 'CORNER GROCER AND BAKERY', 'm_groc', 5411, false);
  ok('a blocked kind of shop is declined', blocked.approve === false && blocked.declineCode === 'mcc_blocked_user', JSON.stringify(blocked).slice(0, 120));
  const tx = sql(`select id from pb.card_tx where auth_id = 'rich_a11'`), txPath = `/account/transactions/${tx}`;
  p = await get(txPath);
  x = await submit(txPath, p.body, (f) => f.includes('value="allow_once"'), { pin: '' });
  ok('a missing PIN is asked for in words, and no code word shows (B30)', x.body.includes('Enter your 6-digit PIN') && !/>\s*pin\s*</i.test(x.body));
  x = await submit(txPath, p.body, (f) => f.includes('value="allow_once"'), { pin: PIN });
  ok('allow once opens a pass for one payment', sql(`select count(*) from pb.card_pass where cardholder_id = '${id}'`) === '1', (/class="alert"[^>]*>([^<]*)/.exec(x.body) ?? [])[1] ?? '');
  ok('and the payment goes through', (await pay(12, 3000, 'CORNER GROCER AND BAKERY', 'm_groc', 5411)).approve === true);
  const park = sql(`select id from pb.card_tx where auth_id = 'rich_a9'`);
  p = await get(`/account/transactions/${park}`);
  await submit(`/account/transactions/${park}`, p.body, (f) => f.includes('value="merchant_block"'), {});
  p = await get('/account/cards');
  ok('a blocked shop is unblocked by its name (B32)', p.body.includes('Unblock CITY PARKING') && !p.body.includes('Unblock m_park'));

  // a physical card: ordered, sent, activated against the fake issuer
  p = await get('/account/cards/physical');
  await submit('/account/cards/physical', p.body, (f) => f.includes('name="line1"'), { name: 'Test Person', line1: '1 Example Street', city: 'Exampletown', region: 'ON', postal: 'A1A 1A1', country: 'CA' });
  await tick();
  await signed('/api/webhooks/issuer', { eventId: 'rich_ship', type: 'card.shipped', cardId: sql(`select issuer_card_id from pb.card where cardholder_id = '${id}' and kind = 'physical'`), at: new Date().toISOString() });
  p = await get('/account/cards');
  await submit('/account/cards', p.body, (f) => f.includes('value="card_activate"'), { 'b:have_it': 'true', pin: PIN });
  ok('a physical card is activated at the issuer at once', sql(`select status from pb.card where cardholder_id = '${id}' and kind = 'physical'`) === 'active');

  // Help: one thread, a photo in it, and only its owner opens the photo
  p = await get('/account/cases');
  await submit('/account/cases', p.body, (f) => f.includes('id="sup"'), { body: 'My parking payment is still pending. When does it settle?' });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  const photo = (bytes, name) => { const fd = new FormData(); fd.set('body', 'The receipt'); fd.set('file', new Blob([bytes], { type: 'image/png' }), name); return get('/account/support', { method: 'POST', body: fd, headers: { origin: BASE } }); };
  x = await photo(png, 'receipt.png');
  const ph = sql(`select f.id from pb.support_photo f where f.cardholder_id = '${id}' limit 1`);
  ok('a photo goes to support and shows in the thread', x.status === 200 && !!ph && (await get('/account/cases')).body.includes(`/account/support/${ph}`), x.body.slice(0, 120));
  ok('a file that is not a photo is refused', (await photo(Buffer.from('<script>1</script>'), 'x.png')).status === 400);
  ok('the owner opens the photo', (await get(`/account/support/${ph}`)).status === 200);
  const mine = jar.get('pb_acct_dev');
  jar.set('pb_acct_dev', strangerJar);
  ok('another person does not', (await get(`/account/support/${ph}`)).status === 404);
  jar.set('pb_acct_dev', mine);
  ok('staff open it from the cardholder page', (await get(`/staff/support-photo/${ph}`)).status === 200 && (await get(`/staff/cardholders/${id}`)).body.includes(`/staff/support-photo/${ph}`));
  p = await get('/account/topup');
  await submit('/account/topup', p.body, (f) => f.includes('value="recovery_open"'), { coin: 'USDT', network: 'Polygon', amount: '40', tx_hash: `0x${'ab'.repeat(32)}`, note: 'I picked the wrong network.' });
  ok('coins on the wrong network open a case', sql(`select count(*) from pb.card_case where cardholder_id = '${id}'`) !== '0');
  const outdoor = sql(`select id from pb.card_tx where auth_id = 'rich_a8'`);
  p = await get(`/account/transactions/${outdoor}`);
  await submit(`/account/transactions/${outdoor}`, p.body, (f) => f.includes('value="dispute_open"'), { reason: 'not_received', details: 'Order 1001 never arrived.' });
  ok('a dispute opens from the payment', sql(`select count(*) from pb.dispute where cardholder_id = '${id}'`) === '1');

  // referral code and the share card; statements
  p = await get('/account/referral');
  ok('an email account has its own referral code (never ref_null)', !p.body.includes('ref_null') && p.body.includes(sql(`select referral_code from pb.cardholder where id = '${id}'`)));
  x = await get('/account/referral/card');
  ok('the share card is a picture', x.status === 200 && (x.headers.get('content-type') ?? '') === 'image/png', `${x.status}`);
  const y = sql(`select to_char(now() at time zone 'America/Toronto', 'YYYY')`);
  x = await get(`/account/statement?month=${y}&format=csv`);
  ok('a whole year downloads, with the top-up and its fee', x.status === 200 && /top-?up/i.test(x.body) && x.body.includes('NORTH FILMS') && x.body.includes('36.00'), x.body.slice(0, 160));
  x = await get(`/account/statement?month=${y}&format=pdf`);
  ok('and as a PDF', x.status === 200 && x.body.startsWith('%PDF'), String(x.status));
  ok('a broken month is refused, not guessed', (await get('/account/statement?month=2026-99&format=csv')).status === 400);

  // points: at least 2,000 for each redemption (owner rule, B55)
  sql(`insert into pb.points_lot (cardholder_id, source, pts, state, available_at) values ('${id}', 'spend', 6400, 'available', now())`);
  ok('a redemption under 2,000 points is refused by the database', (() => { try { return JSON.parse(sql(`select app.ch_do((select id from pb.cardholder_session where cardholder_id = '${id}' and revoked_at is null order by created_at desc limit 1), 'redeem', '{"points": 1500}')`)).ok === false; } catch (e) { return /2,000/.test(String(e.stderr ?? e)); } })());

  // an account from Telegram has no email address: adding one works (B8)
  sql(`insert into pb.cardholder (email, is_test, telegram_user_id) values (null, true, 555010099); insert into pb.cardholder_session (cardholder_id, expires_at) select id, now() + interval '1 day' from pb.cardholder where telegram_user_id = 555010099`);
  const sid = sql(`select s.id from pb.cardholder_session s join pb.cardholder c on c.id = s.cardholder_id where c.telegram_user_id = 555010099`);
  jar.set('pb_acct_dev', session(sid));
  p = await get('/account');
  if (p.body.includes('I accept the terms')) await submit('/account', p.body, (f) => f.includes('I accept the terms'), {});
  p = await get('/account/settings');
  await submit('/account/settings', p.body, (f) => f.includes('id="new-email"'), { email: 'from.telegram@example.test' });
  const mail = sql(`select html from pb.notification_outbox where code = 'cardholder_email_change' and to_address = 'from.telegram@example.test'`);
  const link = /href="[^"]*(\/account\/email\?t=[A-Za-z0-9_-]+)"/.exec(mail)?.[1] ?? '/account/email?t=missing', ask = await get(link);
  x = await submit(link, ask.body, (f) => f.includes('name="t"'), {});   // opening the link changes nothing: the button does
  ok('a Telegram account adds its first email address (B8)', (x.headers.get('location') ?? '').endsWith('/account/security') && sql(`select email from pb.cardholder where telegram_user_id = 555010099`) === 'from.telegram@example.test', `${x.status} ${x.headers.get('location')}`);
  jar.set('pb_acct_dev', mine);
  // delete the account: Settings points to the one page for it (REQ-083); the smoke walks through that page
  ok('Settings links to deleting the account (B46)', (await get('/account/settings')).body.includes('href="/account/delete"'));

  // a concierge request with its details
  p = await get('/account/concierge');
  await submit('/account/concierge', p.body, (f) => f.includes('name="offer"'), { note: 'Two nights by the lake for two people', category: 'stay', from: sql(`select to_char(now() + interval '60 days', 'YYYY-MM-DD')`), to: sql(`select to_char(now() + interval '62 days', 'YYYY-MM-DD')`), budget: '600' });
  ok('a concierge request keeps its kind, dates and budget', sql(`select category || ':' || (date_to - date_from) || ':' || budget_usd::int from pb.concierge_request where cardholder_id = '${id}'`) === 'stay:2:600');
  for (const pth of ACCOUNT_PAGES) { const r = await get(`/account${pth}`); ok(`/account${pth} renders with one h1`, r.status === 200 && (r.body.match(/<h1[\s>]/g) ?? []).length === 1, String(r.status)); }
  sql(`insert into pb.leaderboard_prize (month, cardholder_id, place, name, active, cents) values (date_trunc('month', now() - interval '1 month')::date, '${id}', 1, 'RichOne', 4, 79900)`);
  p = await get('/admin/cards?view=leaderboard');
  ok('a leaderboard prize waits for an Admin', p.body.includes('RichOne') && p.body.includes('$799'));
  return { jar: jar.get('pb_acct_dev'), id, tx, outdoor, park, card: cardId };
}

const chromiumOf = () => {
  for (const from of [import.meta.url, `${process.env.PW_DIR ?? '/tmp/pw'}/x.js`]) { try { return createRequire(from)('playwright').chromium; } catch { /* the next place */ } }
  return null;
};
/** Every account page at four widths, folds closed and open: no sideways scroll, no broken word, no clipped or overlapping text, 44 px buttons on phones. */
export async function accountLayout({ ok, sql, BASE, UA, who, shots, only }) {
  const chromium = chromiumOf();
  if (!chromium) { ok('a browser for the account layout check', !process.env.CI, 'playwright is not installed'); console.log('account layout check skipped: no browser here'); return; }
  const exe = process.env.PB_CHROMIUM ?? process.env.CHROME_PATH ?? (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : '');
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  try {
    if (shots) mkdirSync(shots, { recursive: true });
    { const pg = await browser.newPage(); const bad = await selfTestLayout(pg); ok('the layout audit finds what it should and nothing else', bad.length === 0, bad.join(' | ')); await pg.close(); }
    const pages = [...ACCOUNT_PAGES.map((p) => [p === '' ? 'home' : p.slice(1).replace('/', '-'), `/account${p}`]), ['payment-declined', `/account/transactions/${who.tx}`], ['payment-dispute', `/account/transactions/${who.outdoor}`], ['reveal', `/account/cards/${who.card}/reveal`],
      ['sign-in', '/account/sign-in'], ['recover', '/account/recover']];
    for (const [w, hgt] of [[320, 640], [375, 812], [768, 1024], [1440, 900]]) {
      const signedIn = await browser.newContext({ viewport: { width: w, height: hgt }, userAgent: UA, bypassCSP: true, reducedMotion: 'reduce' }), out = await browser.newContext({ viewport: { width: w, height: hgt }, userAgent: UA, bypassCSP: true, reducedMotion: 'reduce' });
      await signedIn.addCookies([{ name: 'pb_acct_dev', value: who.jar, url: BASE }]);
      for (const [name, path] of pages) {
        if (only && !only.includes(name)) continue;
        const pg = await (['sign-in', 'recover'].includes(name) ? out : signedIn).newPage(), errors = [];
        pg.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
        const r = await pg.goto(BASE + path, { waitUntil: 'load' });
        await pg.waitForTimeout(500);   // the page wakes up; a live page never goes quiet, so not networkidle
        const closed = await auditLayout(pg);
        if (shots) await pg.screenshot({ path: `${shots}/${name}-${w}.png`, fullPage: true });
        await pg.evaluate(() => document.querySelectorAll('main details').forEach((d) => { d.open = true; }));
        await pg.waitForTimeout(150);
        const open = (await auditLayout(pg)).filter((f) => !closed.includes(f));
        if (shots && await pg.locator('main details').count()) await pg.screenshot({ path: `${shots}/${name}-${w}-open.png`, fullPage: true });
        ok(`${path} at ${w} px has no layout fault`, r?.status() === 200 && closed.length + open.length === 0, `${r?.status()} ${[...closed, ...open.map((f) => `opened: ${f}`)].slice(0, 8).join(' | ')}`);
        ok(`${path} at ${w} px has no script error`, errors.length === 0, errors.join(' | '));
        await pg.close();
      }
      await signedIn.close(); await out.close();
    }
    if (!only) { await filesCarryOn({ ok, sql, browser, BASE, UA, who, shots }); await toastStays({ ok, browser, BASE, UA, who }); await states({ ok, sql, browser, BASE, UA, who, shots }); }
  } finally { await browser.close(); }
}
/** The same pages in the states a person meets them in: a quote, the address, a transfer on its way, frozen, paused, to activate, terms to accept, deletion asked. */
async function states({ ok, sql, browser, BASE, UA, who, shots }) {
  const mine = `cardholder_id = '${who.id}'`;
  const STATES = [
    ['a quote to confirm', '/account/topup', `insert into pb.fund_quote select (jsonb_populate_record(q, jsonb_build_object('id', gen_random_uuid(), 'status', 'open', 'created_at', now(), 'expires_at', now() + interval '30 minutes'))).* from pb.fund_quote q where ${mine} limit 1`],
    ['the address and a transfer on its way', '/account/topup', `update pb.fund_quote set status = 'confirmed', expires_at = now() + interval '30 minutes' where ${mine};
      insert into pb.fund_deposit (cardholder_id, asset_id, tx_hash, amount, confirmations, status, screening) values ('${who.id}', 'usdt-trc20', 'richinflight', 50, 6, 'confirming', 'clear')`],
    ['frozen and paused', '/account/cards', `update pb.card set status = 'frozen', frozen_by = 'user' where ${mine}; update pb.cardholder set pause_until = now() + interval '5 days', deletion_requested_at = now(), delete_due_at = now() + interval '30 days' where id = '${who.id}'`],
    ['frozen and paused, home', '/account', ''], ['deletion asked', '/account/settings', ''],
    ['a card to activate', '/account/cards', `update pb.card set status = 'shipped', frozen_by = null where ${mine} and kind = 'physical'; update pb.card_shipment set status = 'shipped' where card_id in (select id from pb.card where ${mine})`],
    ['new terms to accept', '/account', `update pb.cardholder set terms_accepted = null where id = '${who.id}'`]];
  for (const [what, path, set] of STATES) {
    if (set) sql(set);
    for (const w of [320, 375, 768, 1440]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: 812 }, userAgent: UA, bypassCSP: true, reducedMotion: 'reduce' });
      await ctx.addCookies([{ name: 'pb_acct_dev', value: who.jar, url: BASE }]);
      const pg = await ctx.newPage(), r = await pg.goto(BASE + path, { waitUntil: 'load' });
      await pg.waitForTimeout(500);
      const f = await auditLayout(pg);
      if (shots) await pg.screenshot({ path: `${shots}/state-${what.replace(/[^a-z]+/g, '-')}-${w}.png`, fullPage: true });
      ok(`${path}, ${what}, at ${w} px has no layout fault`, r?.status() === 200 && f.length === 0, f.slice(0, 8).join(' | '));
      await ctx.close();
    }
  }
}
/** REQ-112: a person picks several files at once, goes to another page while they are on their way, and finds them saved. */
async function filesCarryOn({ ok, sql, browser, BASE, UA, who, shots }) {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, userAgent: UA });
  await ctx.addCookies([{ name: 'pb_acct_dev', value: who.jar, url: BASE }]);
  const pg = await ctx.newPage(), count = () => Number(sql(`select count(*) from pb.dispute_evidence where cardholder_id = '${who.id}'`)), before = count();
  let hold = true;
  await pg.route('**/account/evidence', async (r) => { while (hold) await new Promise((x) => setTimeout(x, 100)); await r.continue(); });
  await pg.goto(`${BASE}/account/cases`, { waitUntil: 'load' });
  await pg.getByText('Add evidence', { exact: true }).click();
  await pg.getByLabel('What is it? (optional)').fill('Chat with the shop');
  const colours = await pg.evaluate(() => ['#ff4fa3', '#33cc99', '#ffcc00'].map((c) => { const v = document.createElement('canvas'); v.width = v.height = 60; const g = v.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 60, 60); return v.toDataURL('image/png').split(',')[1]; }));
  await pg.getByTestId('evidence-input').setInputFiles(colours.map((b, i) => ({ name: `chat-${i + 1}.png`, mimeType: 'image/png', buffer: Buffer.from(b, 'base64') })));
  const shown = await pg.getByText('0 of 3 sent. You can carry on.').waitFor({ timeout: 10_000 }).then(() => true, () => false);
  const kept = await pg.evaluate(async () => (await indexedDB.databases()).some((d) => /piggybank-account/.test(d.name ?? '')) ? new Promise((res) => { const q = indexedDB.open('piggybank-account-uploads'); q.onsuccess = () => { const a = q.result.transaction('rows').objectStore('rows').getAll(); a.onsuccess = () => res(a.result.length); }; q.onerror = () => res(-1); }) : 0);
  if (shots) await pg.screenshot({ path: `${shots}/evidence-sending-375.png`, fullPage: true });
  await pg.getByRole('navigation', { name: 'Main places' }).getByRole('link', { name: 'Home' }).click();
  await pg.waitForURL(`${BASE}/account`);
  const tray = await pg.getByTestId('upload-tray').getByText('Sending 3 files.').waitFor({ timeout: 10_000 }).then(() => true, () => false);
  if (shots) await pg.screenshot({ path: `${shots}/evidence-tray-375.png` });
  hold = false;
  await pg.getByTestId('upload-tray').waitFor({ state: 'detached', timeout: 20_000 }).catch(() => undefined);
  ok('several files picked at once are saved while the person is on another page', shown && tray && count() === before + 3, `${shown} ${tray} ${before} ${count()}`);
  ok('evidence is never written to the device', kept === 0, String(kept));
  await pg.goto(`${BASE}/account/cases`, { waitUntil: 'load' });
  ok('and they are on the dispute with the label given once', await pg.getByRole('list', { name: 'Your files' }).getByRole('link', { name: 'Chat with the shop' }).count() === 3);
  await ctx.close();
}
/** B12, B22: the form goes away because of what it did, and the message still shows and is read out. */
async function toastStays({ ok, browser, BASE, UA, who }) {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, userAgent: UA, bypassCSP: true });
  await ctx.addCookies([{ name: 'pb_acct_dev', value: who.jar, url: BASE }]);
  const pg = await ctx.newPage();
  await pg.goto(`${BASE}/account/cards/${who.card}/reveal`, { waitUntil: 'load' });
  await pg.waitForTimeout(800);
  await pg.getByLabel('Your 6-digit PIN').fill(PIN);
  await pg.getByRole('button', { name: 'Show card details' }).click();
  const digits = await pg.frameLocator('iframe').getByText(/\d{4} ?\d{4} ?\d{4} ?\d{4}/).first().waitFor({ timeout: 10_000 }).then(() => true, () => false);
  ok('card details show in the issuer view after the PIN, and never in our own page', digits && !/\d{4} ?\d{4} ?\d{4} ?\d{4}/.test(await pg.locator('main').innerText()));
  await pg.goto(`${BASE}/account`, { waitUntil: 'load' });
  await pg.waitForTimeout(800);
  const freeze = pg.getByRole('button', { name: /^Freeze/ });
  await freeze.first().click();
  const pill = pg.getByTestId('pill'), seen = await pill.waitFor({ state: 'visible', timeout: 10_000 }).then(() => true, () => false);
  const spoken = await pg.waitForFunction(() => (document.querySelector('[data-testid="toast-live"]')?.textContent ?? '').length > 3, null, { timeout: 5000 }).then(() => true, () => false);
  const stays = await pill.isVisible();
  await freeze.first().waitFor({ state: 'detached', timeout: 8000 }).catch(() => undefined);
  ok('after Freeze the button is gone, the message stays, and the live region reads it out (B12, B22)', seen && stays && spoken && await freeze.count() === 0, `${seen} ${stays} ${spoken} ${await freeze.count()}`);
  await ctx.close();
}
