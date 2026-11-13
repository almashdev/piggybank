#!/usr/bin/env -S node --experimental-strip-types --no-warnings
// Smoke, SEO audit and end-to-end against the real standalone build and a fresh database, with no browser:
//   1. every public page answers 200 with one h1; a missing page answers 404; private pages are closed
//   2. the kit SEO audit over the sitemap (titles, descriptions, canonicals, JSON-LD, robots, orphans, soft 404)
//   3. the quality gate on the wire: a gated page is indexable and listed, a page below the gate is noindex and unlisted
//   4. Telegram: the button makes a token, the webhook refuses a wrong secret, /start makes one lead tied to the visit
//   5. staff sign-in with password and TOTP through the real forms, a reply from the inbox reaches the (fake) bot,
//      every portal page renders for the role, and a suspended person is out on the next request
// Needs: `next build` done, PB_PGURL (a superuser URL on a Postgres you run), PORT (default 3109).
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { runAudit } from '../../packages/kit/src/seo/audit.ts';
import { codeAt } from '../../packages/kit/src/auth/totp.ts';
import { hashPassword } from '../../src/lib/auth/password.ts';

const ROOT = new URL('../..', import.meta.url).pathname;
const ADMIN = process.env.PB_PGURL ?? 'postgresql://postgres@127.0.0.1:55409/postgres';
const PORT = process.env.PORT ?? '3109';
const BASE = `http://127.0.0.1:${PORT}`;
const DB = 'pb_smoke';
const DB_ADMIN = `${ADMIN.replace(/\/[^/]*$/, '')}/${DB}`;
const u = new URL(ADMIN);
const DB_APP = `postgresql://pb_server@${u.host}/${DB}`;
const WEBHOOK_SECRET = randomBytes(24).toString('hex'), TICK_SECRET = randomBytes(24).toString('hex');
const PASSWORD = `smoke-${randomBytes(9).toString('hex')}`;

let failed = 0, passed = 0;
const ok = (name, cond, detail = '') => { if (cond) passed++; else { failed++; console.log(`FAIL ${name} ${detail}`); } };
const sql = (q) => execFileSync('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', DB_ADMIN, '-c', q], { encoding: 'utf8' }).trim();

// ---------------------------------------------------------------- database
execFileSync('bash', ['scripts/test-db.sh'], { cwd: ROOT, env: { ...process.env, PB_PGURL: ADMIN, PB_DB: DB, PB_SKIP_TESTS: '1' }, stdio: 'ignore' });
sql(`select app.bootstrap_owner('owner@example.test', 'Owner', '${await hashPassword(PASSWORD)}')`);
sql(`update pb.setting set value = '"PiggySmokeBot"' where key = 'telegram_bot';
     update pb.setting set value = '"0123456789abcdef0123456789abcdef"' where key = 'indexnow_key';
     update pb.setting set value = 'true' where key = 'games_on';
     update pb.setting set value = '"fake"' where key = 'issuer_mode';
     update pb.setting set value = '0' where key = 'support_hours_from'; update pb.setting set value = '1440' where key = 'support_hours_until';
     update pb.seo_coin set accepted = true where slug = 'usdt';
     update pb.seo_pair set accepted = true where coin = 'usdt' and network in ('trc20', 'erc20', 'bep20', 'solana');
     insert into pb.seo_fact (subject, label, value, source) select 'pair:usdt/' || n, 'Test fact ' || g, 'test value ' || n || ' ' || g, 'Smoke fixture' from unnest(array['trc20','erc20','bep20','solana']) n, generate_series(1, 8) g;
     insert into pb.seo_fact (subject, label, value, source) select 'own', 'Test fee ' || g, 'test value ' || g, 'Smoke fixture' from generate_series(1, 3) g;
     insert into pb.job_posting (slug, title, summary, body, status, published_at) values ('support-agent', 'Support agent', 'Answer cardholders in Telegram and by email, in clear and friendly English, every working day.', 'What you will do.', 'open', now());
     insert into pb.game_prize (label, weight) values ('Smoke prize', 1);
     update pb.setting set value = 'true' where key = 'concierge_on';
     insert into pb.business (slug, name, allowed_origins) values ('alpha-co', 'Alpha Co', '{https://alpha.example.test}');
     insert into pb.cardholder (email, is_test) values ('biz@example.test', true);
     insert into pb.business_member (business_id, cardholder_id) select b.id, c.id from pb.business b, pb.cardholder c where b.slug = 'alpha-co' and c.email = 'biz@example.test';
     insert into pb.pay_address (token, network, address) values ('USDT', 'trc20', 'TEST-RECEIVING-ADDRESS-000001');`);

// ---------------------------------------------------------------- server
if (!existsSync(`${ROOT}.next/standalone/server.js`)) { console.error('run `next build` first'); process.exit(2); }
cpSync(`${ROOT}.next/static`, `${ROOT}.next/standalone/.next/static`, { recursive: true });
cpSync(`${ROOT}public`, `${ROOT}.next/standalone/public`, { recursive: true });
const server = spawn('node', ['server.js'], { cwd: `${ROOT}.next/standalone`, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NODE_ENV: 'production', PORT, HOSTNAME: '127.0.0.1',
  APP_URL: BASE, DATABASE_URL: DB_APP, DATA_BACKEND: 'postgres', PB_FAKE_INTEGRATIONS: '1', PB_DEV_INSECURE_COOKIE: '1', SEARCH_SCOPE: 'full',
  PB_COOKIE_SECRET: randomBytes(32).toString('base64'), PB_IP_SALT: randomBytes(32).toString('base64'), PB_KEY_ENC: randomBytes(32).toString('base64'),
  TELEGRAM_WEBHOOK_SECRET: WEBHOOK_SECRET, TICK_SECRET } });
let log = '';
server.stdout.on('data', (d) => { log += d; }); server.stderr.on('data', (d) => { log += d; });
const stop = () => { try { server.kill('SIGTERM'); } catch { /* gone */ } };
process.on('exit', stop);
for (let i = 0; i < 60; i++) { try { if ((await fetch(`${BASE}/healthz`)).ok) break; } catch { /* not up yet */ } await new Promise((r) => setTimeout(r, 500)); }

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130 Safari/537.36';
const jar = new Map();
const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
async function get(path, o = {}) {
  const r = await fetch(BASE + path, { redirect: 'manual', ...o, headers: { 'user-agent': UA, cookie: cookie(), ...(o.headers ?? {}) } });
  for (const c of r.headers.getSetCookie?.() ?? []) { const [kv] = c.split(';'); const i = kv.indexOf('='); const v = kv.slice(i + 1); if (v) jar.set(kv.slice(0, i), v); else jar.delete(kv.slice(0, i)); }
  return { status: r.status, body: await r.text(), headers: r.headers };
}
/** Submit a server-action form the way a browser without scripts does: the form's own hidden fields plus ours. */
async function submit(path, html, pick, fields) {
  const forms = [...html.matchAll(/<form[^>]*>([\s\S]*?)<\/form>/g)].map((m) => m[1]).filter(pick);
  if (!forms.length) throw new Error(`no matching form on ${path}`);
  const fd = new FormData();
  for (const m of forms[0].matchAll(/<input[^>]*type="hidden"[^>]*>/g)) { const n = /name="([^"]*)"/.exec(m[0])?.[1]; const v = /value="([^"]*)"/.exec(m[0])?.[1] ?? ''; if (n) fd.append(n, v.replace(/&quot;/g, '"').replace(/&amp;/g, '&')); }
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return get(path, { method: 'POST', body: fd, headers: { origin: BASE } });
}

try {
  // ---------------------------------------------------------------- 1. pages
  const health = JSON.parse((await get('/api/health')).body);
  ok('health is ok and the schema matches', health.ok === true && health.schema === health.db_schema, JSON.stringify(health));
  const PUBLIC = ['/', '/how-it-works', '/fees', '/faq', '/contact', '/play', '/careers', '/careers/support-agent', '/legal/privacy', '/legal/terms', '/legal/cookies', '/spend', '/spend/usdt', '/spend/usdt/trc20', '/compare'];
  for (const p of PUBLIC) {
    const r = await get(p);
    ok(`${p} answers 200`, r.status === 200, String(r.status));
    ok(`${p} has exactly one h1`, (r.body.match(/<h1[\s>]/g) ?? []).length === 1);
    ok(`${p} carries the Telegram call to action`, r.body.includes('/go/telegram?from='));
    ok(`${p} has no long dash`, !/[\u2014\u2013]/.test(r.body.replace(/<script[\s\S]*?<\/script>/g, '')));
    ok(`${p} sends a nonce CSP and HSTS`, /nonce-/.test(r.headers.get('content-security-policy') ?? '') && !!r.headers.get('strict-transport-security'));
  }
  ok('every response names the schema it was built for', (await get('/')).headers.get('x-schema') === String(health.schema).padStart(4, '0'));
  ok('a missing page answers 404', (await get('/no-such-page')).status === 404);
  ok('a coin that is off answers 404', (await get('/spend/btc')).status === 404);
  ok('a pair that does not exist answers 404', (await get('/spend/sol/trc20')).status === 404);
  const syn = await get('/spend/tether/tron');
  ok('a synonym answers 308 or 301 in one hop', [301, 308].includes(syn.status) && syn.headers.get('location')?.endsWith('/spend/usdt/trc20'), `${syn.status} ${syn.headers.get('location')}`);
  for (const p of ['/staff', '/admin', '/staff/leads', '/admin/settings']) { const r = await get(p); ok(`${p} sends a stranger to sign-in`, r.status === 307 && (r.headers.get('location') ?? '').includes('/sign-in'), String(r.status)); }
  ok('the tick refuses a call without its secret', (await get('/api/tick', { method: 'POST' })).status === 401);
  ok('a cross-site form post is refused', (await get('/contact', { method: 'POST', body: 'x=1', headers: { origin: 'https://evil.example.test', 'content-type': 'application/x-www-form-urlencoded' } })).status === 403);
  ok('a scraper bot is refused', (await get('/', { headers: { 'user-agent': 'AhrefsBot/7.0' } })).status === 403);
  ok('a crawler cannot fetch a portal page', (await get('/staff', { headers: { 'user-agent': 'Googlebot/2.1' } })).status === 403);
  ok('the IndexNow key file is served', (await get('/indexnow.txt')).body === '0123456789abcdef0123456789abcdef');
  const feed = JSON.parse((await get('/careers/feed.json')).body);
  ok('the careers feed has exactly the contract shape and no pay field', JSON.stringify(Object.keys(feed)) === '["roles","updated_at"]' && feed.roles.length === 1 && JSON.stringify(Object.keys(feed.roles[0])) === '["id","title","business","type","location","summary","apply_url"]' && feed.roles[0].business === 'piggybank' && feed.roles[0].apply_url === `${BASE}/careers/support-agent` && !JSON.stringify(feed).match(/salary|pay/i));
  ok('/app sends a stranger home and the link files wait for their ids', (await get('/app')).headers.get('location') === `${BASE}/` && (await get('/.well-known/assetlinks.json')).status === 404 && (await get('/.well-known/apple-app-site-association')).status === 404);
  ok('llms.txt lists the pages', (await get('/llms.txt')).body.includes('/how-it-works'));

  // ---------------------------------------------------------------- 2. SEO audit
  const audit = await runAudit({ base: BASE, siteTypes: ['Organization', 'WebSite'], noindexPaths: ['/sign-in', '/unsubscribe'], mustDisallow: ['/admin', '/staff', '/api/'],
    rulesFor: (p) => (p === '/' ? {} : { requireTypes: ['BreadcrumbList'] }), fetcher: (p) => get(p) });
  for (const p of audit.problems) console.log(`FAIL seo ${p.where}  ${p.message}`);
  failed += audit.problems.length;
  ok('the audit read the sitemap pages', audit.pages >= 16, `${audit.pages} pages`);

  // ---------------------------------------------------------------- 3. the quality gate on the wire
  const map = (await get('/sitemap.xml')).body;
  const gated = await get('/spend/usdt/trc20'), below = await get('/spend/usdt');
  ok('a gated page is indexable and self-canonical', !/noindex/.test(gated.body) && gated.body.includes(`<link rel="canonical" href="${BASE}/spend/usdt/trc20"`));
  ok('a gated page shows its facts and FAQ JSON-LD', gated.body.includes('test value trc20 8') && gated.body.includes('FAQPage'));
  ok('a gated page is in the sitemap', map.includes(`${BASE}/spend/usdt/trc20</loc>`));
  ok('a page below the gate answers 200 with noindex and no canonical', below.status === 200 && /<meta name="robots" content="noindex, follow"/.test(below.body) && !below.body.includes('rel="canonical"'));
  ok('a page below the gate is not in the sitemap', !map.includes(`${BASE}/spend/usdt</loc>`));
  ok('no gated page links to a page below the gate', !/href="\/spend\/usdt"/.test(gated.body.split('aria-label="Related pages"')[1] ?? ''));
  ok('programmatic pages are cacheable at the edge', (gated.headers.get('cache-control') ?? '').includes('s-maxage=86400'));

  // ---------------------------------------------------------------- 4. Telegram
  await get('/api/consent', { method: 'POST', body: JSON.stringify({ choice: 'yes' }), headers: { 'content-type': 'application/json', origin: BASE } });
  ok('accepting cookies sets the visitor id', jar.has('pb_v'));
  await get('/api/track', { method: 'POST', body: JSON.stringify({ kind: 'page_view', path: '/fees' }), headers: { 'content-type': 'application/json', origin: BASE } });
  const go = await get('/go/telegram?from=/fees');
  const start = /^https:\/\/t\.me\/PiggySmokeBot\?start=([A-Za-z0-9_-]{16,64})$/.exec(go.headers.get('location') ?? '')?.[1];
  ok('the Telegram button redirects to the bot with a start token', go.status === 302 && !!start, go.headers.get('location') ?? '');
  const update = { update_id: 9001, message: { message_id: 1, text: `/start ${start}`, chat: { id: 555010077, type: 'private' }, from: { id: 555010077, username: 'smoke_user', first_name: 'Smoke' } } };
  const hook = (body, secret) => get('/api/webhooks/telegram', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...(secret ? { 'x-telegram-bot-api-secret-token': secret } : {}) } });
  ok('the webhook refuses a missing secret', (await hook(update)).status === 401);
  ok('the webhook refuses a wrong secret', (await hook(update, 'x'.repeat(48))).status === 401);
  ok('the webhook accepts the right secret', (await hook(update, WEBHOOK_SECRET)).status === 200);
  await hook(update, WEBHOOK_SECRET);
  ok('one lead, linked to the visit that clicked', sql(`select count(*) || ':' || bool_and(visitor = '${jar.get('pb_v')}') from pb.lead where telegram_user_id = 555010077`) === '1:true');
  ok('the visit, the click and the start are signals of that visitor', sql(`select count(distinct kind) from pb.visitor_signal where visitor = '${jar.get('pb_v')}' and kind in ('fees_view','page_view','telegram_click','bot_start')`) === '3');
  ok('the welcome went out through the bot', sql(`select send_status from pb.tg_message where chat_id = 555010077 and direction = 'out' and auto`) === 'sent');
  await hook({ ...update, update_id: 9002, message: { ...update.message, message_id: 2, text: 'How do I top up?' } }, WEBHOOK_SECRET);

  // ---------------------------------------------------------------- 4b. cardholder portal (test issuer)
  ok('the account page sends a stranger to its sign-in', ((await get('/account')).headers.get('location') ?? '').includes('/account/sign-in'));
  const signInAs = async (email) => {
    for (const k of [...jar.keys()]) if (k.startsWith('pb_acct')) jar.delete(k);
    const f = await get('/account/sign-in');
    await submit('/account/sign-in', f.body, (x) => x.includes('name="email"'), { email });
    const link = /href="[^"]*(\/account\/verify\?t=[A-Za-z0-9_-]+)"/.exec(sql(`select html from pb.notification_outbox where code = 'cardholder_magic_link' and to_address = '${email}' order by created_at desc limit 1`))?.[1];
    const v = await get(link ?? '/account/verify?t=missing');
    return { link, status: v.status, to: v.headers.get('location') ?? '' };
  };
  const amy = await signInAs('amy@example.test');
  ok('the emailed link signs the cardholder in', amy.status === 303 && amy.to.endsWith('/account'), `${amy.status} ${amy.to}`);
  ok('the link works once', ((await get(amy.link)).headers.get('location') ?? '').includes('link=bad'));
  let acct = await get('/account');
  ok('new terms must be accepted first', acct.body.includes('I accept the terms') && !acct.body.includes('data-testid="card"'));
  await submit('/account', acct.body, (x) => x.includes('I accept the terms'), {});
  acct = await get('/account');
  const amy4 = /•••• •••• •••• (\d{4})/.exec(acct.body)?.[1];
  ok('the cardholder sees a masked card, balance, top-up route and payments', !!amy4 && acct.body.includes('TEST-ADDRESS-') && acct.body.includes('Test merchant one'));
  ok('no full card number or security code reaches the browser', !/\d{4}[ -]?\d{4}[ -]?\d{4}[ -]?\d{4}/.test(acct.body) && !/cvv|"pin"/i.test(acct.body));
  await submit('/account', acct.body, (x) => x.includes('name="freeze"'), {});
  ok('freezing the card shows at once', (await get('/account')).body.includes('Unfreeze card'));
  await submit('/account', acct.body, (x) => x.includes('id="sup"'), { body: 'Smoke: my top-up has not arrived.' });
  const amyJar = jar.get('pb_acct_dev');
  await signInAs('ben@example.test');
  acct = await get('/account');
  await submit('/account', acct.body, (x) => x.includes('I accept the terms'), {});
  acct = await get('/account');
  ok('a second cardholder sees only their own data', !acct.body.includes('amy@example.test') && !acct.body.includes('Smoke: my top-up') && acct.body.includes('ben@example.test') && /•••• •••• •••• \d{4}/.test(acct.body));
  sql(`update pb.setting set value = 'true' where key = 'issuer_fake_down'`);
  acct = await get('/account');
  ok('with the issuer down the portal shows the last good copy with its time', acct.body.includes('This is the last copy we have, from') && /•••• •••• •••• \d{4}/.test(acct.body) && acct.status === 200);
  sql(`update pb.setting set value = 'false' where key = 'issuer_fake_down'`);
  ok('no card number is stored or logged', sql(`select count(*) from pb.card_snapshot where data::text ~ '[0-9]{4}[ -]?[0-9]{4}[ -]?[0-9]{4}'`) === '0' && !/\d{4}[ -]\d{4}[ -]\d{4}[ -]\d{4}/.test(log));
  ok('the cardholder session cookie is set and distinct per person', !!amyJar && amyJar !== jar.get('pb_acct_dev'));

  // ---------------------------------------------------------------- 4c. concierge: request, quote, crypto payment (test chain), widget
  const benJar = jar.get('pb_acct_dev');
  await signInAs('biz@example.test');
  const bizJar = jar.get('pb_acct_dev');
  const as = (v) => jar.set('pb_acct_dev', v);
  let biz = await get('/account/business');
  await submit('/account/business', biz.body, (x) => x.includes('id="o-title"'), { title: 'Smoke offer', summary: 'A sample offer used by the smoke run only.' });
  as(amyJar);
  let cg = await get('/account/concierge');
  ok('a cardholder sees the offer', cg.body.includes('Smoke offer'));
  await submit('/account/concierge', cg.body, (x) => x.includes('name="offer"'), { note: 'For two people' });
  as(bizJar);
  biz = await get('/account/business');
  ok('the business admin sees the request with the email masked', biz.body.includes('For two people') && biz.body.includes('a***@example.test') && !biz.body.includes('amy@example.test'));
  await submit('/account/business', biz.body, (x) => x.includes('name="amount"'), { amount: '25', route: 'USDT/trc20' });
  ok('the quote email is queued and carries no address', sql(`select count(*) from pb.notification_outbox where code = 'concierge_quote' and to_address = 'amy@example.test' and html not like '%TEST-RECEIVING%'`) === '1');
  as(benJar);
  ok('another account has no business page and none of the requests', (await get('/account/business')).body.includes('No business on this account') && !(await get('/account/concierge')).body.includes('For two people'));
  as(amyJar);
  cg = await get('/account/concierge');
  ok('the pay page shows the exact amount, network and address', /25\.00\d{4} USDT/.test(cg.body) && cg.body.includes('TEST-RECEIVING-ADDRESS-000001') && cg.body.includes('Send exactly'));
  await submit('/account/concierge', cg.body, (x) => x.includes('Send a test payment'), {});
  const tk = () => get('/api/tick', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
  await tk(); await tk();
  ok('below the confirmations setting the order is not paid', sql(`select status from pb.concierge_request where note = 'For two people'`) === 'quoted');
  await tk();
  ok('at the confirmations setting the order turns paid', sql(`select r.status || ':' || p.status || ':' || p.confirmations from pb.concierge_request r join pb.payment p on p.request_id = r.id where r.note = 'For two people'`) === 'paid:confirmed:3');
  ok('the cardholder sees it paid and gets the email', (await get('/account/concierge')).body.includes('Paid. The business has your order.') && sql(`select count(*) from pb.notification_outbox where code = 'concierge_paid'`) === '1');
  const wd = await get('/widget/alpha-co');
  ok('the widget renders the offers', wd.status === 200 && wd.body.includes('Smoke offer') && !/<script/.test(wd.body));
  ok('the widget may be framed only by the allowed origin', /frame-ancestors https:\/\/alpha\.example\.test$/.test(wd.headers.get('content-security-policy') ?? '') && !wd.headers.get('x-frame-options'), wd.headers.get('content-security-policy') ?? '');
  const other = await get('/fees');
  ok('every other page refuses framing', /frame-ancestors 'none'/.test(other.headers.get('content-security-policy') ?? '') && other.headers.get('x-frame-options') === 'DENY');
  ok('an unknown widget answers 404', (await get('/widget/nope-co')).status === 404);

  // ---------------------------------------------------------------- 4d. account extras: password, change of email, Telegram sign-in
  as(amyJar);
  let set = await get('/account/settings');
  ok('the sign-in settings page opens', set.status === 200 && set.body.includes('Sign-in settings') && set.body.includes('Connect Telegram'));
  const PW = `pw-${randomBytes(9).toString('hex')}`;
  let x = await submit('/account/settings', set.body, (f) => f.includes('name="confirm"'), { password: PW, confirm: 'something-else-123' });
  ok('two different passwords are refused', x.body.includes('not the same') && sql(`select count(*) from pb.cardholder where password_hash is not null`) === '0');
  await submit('/account/settings', set.body, (f) => f.includes('name="confirm"'), { password: PW, confirm: PW });
  ok('a password is stored as a hash and the notice is queued', sql(`select (password_hash like 'scrypt$%') and position('${PW}' in password_hash) = 0 from pb.cardholder where email = 'amy@example.test'`) === 't' && sql(`select count(*) from pb.notification_outbox where code = 'cardholder_security_notice' and to_address = 'amy@example.test'`) === '1');
  jar.delete('pb_acct_dev');
  let si = await get('/account/sign-in');
  x = await submit('/account/sign-in', si.body, (f) => f.includes('name="password"'), { email: 'amy@example.test', password: 'not-the-password-1' });
  ok('a wrong password does not sign a cardholder in', x.status === 200 && x.body.includes('do not match') && !jar.has('pb_acct_dev'));
  x = await submit('/account/sign-in', si.body, (f) => f.includes('name="password"'), { email: 'nobody@example.test', password: PW });
  ok('an unknown address gets the same answer', x.body.includes('do not match'));
  x = await submit('/account/sign-in', si.body, (f) => f.includes('name="password"'), { email: 'amy@example.test', password: PW });
  ok('the right password signs in', x.status === 303 && (x.headers.get('location') ?? '').endsWith('/account') && (await get('/account')).body.includes('amy@example.test'), `${x.status}`);
  // connect Telegram, then sign in through the bot with the code only this browser shows
  set = await get('/account/settings');
  x = await submit('/account/settings', set.body, (f) => f.includes('data-testid="tg-link"'), {});
  const linkTok = /^https:\/\/t\.me\/PiggySmokeBot\?start=(link_[A-Za-z0-9_-]{20,56})$/.exec(x.headers.get('location') ?? '')?.[1];
  ok('connecting Telegram opens the bot with a one-time link', x.status === 303 && !!linkTok, x.headers.get('location') ?? '');
  const tgMsg = (id, text) => hook({ update_id: id, message: { message_id: id, text, chat: { id: 555010088, type: 'private' }, from: { id: 555010088, first_name: 'Amy' } } }, WEBHOOK_SECRET);
  await tgMsg(9101, `/start ${linkTok}`);
  ok('the bot connects the account and says so', sql(`select telegram_user_id from pb.cardholder where email = 'amy@example.test'`) === '555010088' && sql(`select send_status from pb.tg_message where chat_id = 555010088 and body like 'Connected%'`) === 'sent');
  jar.delete('pb_acct_dev');
  si = await get('/account/sign-in');
  x = await submit('/account/sign-in', si.body, (f) => f.includes('data-testid="tg-login"'), {});
  ok('Telegram sign-in starts on its own page', x.status === 303 && (x.headers.get('location') ?? '').endsWith('/account/sign-in/telegram'), `${x.status} ${x.headers.get('location')}`);
  const tgp = await get('/account/sign-in/telegram');
  const code = /data-testid="tg-code"[^>]*>(\d{6})</.exec(tgp.body)?.[1], loginTok = /start=(login_[A-Za-z0-9_-]{20,56})"/.exec(tgp.body)?.[1];
  ok('the page shows the bot link and a 6-digit code', !!code && !!loginTok);
  x = await submit('/account/sign-in/telegram', tgp.body, (f) => f.includes('name="go"'), {});
  ok('before the bot confirms, Continue signs nobody in', x.body.includes('Not confirmed yet') && !jar.has('pb_acct_dev'));
  await tgMsg(9102, `/start ${loginTok}`);
  await tgMsg(9103, code === '000000' ? '111111' : '000000');
  x = await submit('/account/sign-in/telegram', tgp.body, (f) => f.includes('name="go"'), {});
  ok('a wrong code confirms nothing', x.body.includes('Not confirmed yet'));
  await tgMsg(9104, code);
  x = await submit('/account/sign-in/telegram', tgp.body, (f) => f.includes('name="go"'), {});
  ok('the right code signs the browser in as the connected account', x.status === 303 && (await get('/account')).body.includes('amy@example.test'), `${x.status}`);
  ok('account messages to the bot make no lead and stay out of the inbox', sql(`select (select count(*) from pb.lead where telegram_user_id = 555010088) + (select count(*) from pb.tg_message where chat_id = 555010088 and direction = 'in')`) === '0');
  // change of email: the card stays on the account
  as(benJar);
  const ben4 = /•••• •••• •••• (\d{4})/.exec((await get('/account')).body)?.[1];
  set = await get('/account/settings');
  await submit('/account/settings', set.body, (f) => f.includes('id="new-email"'), { email: 'ben2@example.test' });
  const mail = sql(`select html from pb.notification_outbox where code = 'cardholder_email_change' and to_address = 'ben2@example.test'`);
  const elink = /href="[^"]*(\/account\/email\?t=[A-Za-z0-9_-]+)"/.exec(mail)?.[1];
  ok('the confirmation goes to the new address and the old one is told', !!elink && sql(`select count(*) from pb.notification_outbox where code = 'cardholder_security_notice' and to_address = 'ben@example.test'`) === '1' && sql(`select count(*) from pb.cardholder where email = 'ben@example.test'`) === '1');
  x = await get(elink ?? '/account/email?t=missing');
  ok('the link changes the address and ends every session', (x.headers.get('location') ?? '').includes('email=changed') && sql(`select count(*) from pb.cardholder where email in ('ben@example.test')`) === '0' && ((await get('/account')).headers.get('location') ?? '').includes('/account/sign-in'));
  ok('the link works once', ((await get(elink)).headers.get('location') ?? '').includes('email=bad'));
  await signInAs('ben2@example.test');
  ok('after the change the same card is on the account', !!ben4 && (await get('/account')).body.includes(`•••• •••• •••• ${ben4}`));

  // ---------------------------------------------------------------- 5. staff sign-in, inbox reply, roles, suspension
  let page = await get('/sign-in?next=/staff');
  let r = await submit('/sign-in?next=/staff', page.body, (f) => f.includes('name="password"'), { email: 'owner@example.test', password: 'wrong-password-123' });
  ok('a wrong password does not sign in', r.status === 200 && r.body.includes('do not match') && ![...jar.keys()].some((k) => k.startsWith('pb_staff')));
  r = await submit('/sign-in?next=/staff', page.body, (f) => f.includes('name="password"'), { email: 'owner@example.test', password: PASSWORD });
  ok('the right password moves on to the second step', r.status === 303 && (r.headers.get('location') ?? '').includes('/sign-in/second-factor'), `${r.status} ${r.headers.get('location')}`);
  ok('a password alone does not open the portal', (await get('/staff')).status === 307);
  page = await get('/sign-in/second-factor?next=/staff');
  const enrol = await submit('/sign-in/second-factor?next=/staff', page.body, () => true, {});
  const secret = /<p class="mono">([A-Z2-7 ]{20,})<\/p>/.exec(enrol.body)?.[1]?.replace(/ /g, '');
  ok('enrolment shows the authenticator key', !!secret);
  await submit('/sign-in/second-factor?next=/staff', enrol.body, (f) => f.includes('name="code"'), { code: '000000' });
  ok('a wrong code does not open the portal', (await get('/staff')).status === 307 && sql(`select count(*) from pb.audit_log where action = 'second_factor_failed'`) === '1');
  r = await submit('/sign-in/second-factor?next=/staff', enrol.body, (f) => f.includes('name="code"'), { code: codeAt(secret) });
  ok('the right code shows ten recovery codes once', (r.body.match(/<li>[a-z0-9]{5}-[a-z0-9]{5}<\/li>/g) ?? []).length === 10, String(r.status));
  const PORTAL = ['/staff', '/staff/leads', '/staff/inbox', '/staff/inbox/555010077', '/staff/visitors', '/staff/cardholders', '/staff/todos', '/staff/alerts', '/staff/activity', '/staff/bug',
    '/admin', '/admin/settings', '/admin/seo', '/admin/emails', '/admin/concierge', '/admin/careers', '/admin/games', '/admin/health', '/admin/audit', '/admin/staff'];
  for (const p of PORTAL) { const x = await get(p); ok(`super admin opens ${p}`, x.status === 200 && /<h1/.test(x.body) && /noindex/.test(x.headers.get('x-robots-tag') ?? ''), String(x.status)); }
  const lead = sql(`select id from pb.lead where telegram_user_id = 555010077`);
  ok('the lead page shows what the visitor did', (await get(`/staff/leads/${lead}`)).body.includes('Clicked Open the bot'));
  page = await get('/staff/inbox/555010077');
  ok('the inbox shows the message', page.body.includes('How do I top up?'));
  r = await submit('/staff/inbox/555010077', page.body, (f) => f.includes('value="inbox_reply"'), { body: 'Open the bot menu and choose Top up.' });
  ok('a staff reply reaches the bot chat', sql(`select send_status || ':' || (staff_id is not null) from pb.tg_message where chat_id = 555010077 and body like 'Open the bot menu%'`) === 'sent:true', r.status + ' ' + r.body.slice(0, 200));
  ok('the reply closed the to-do and set the lead to contacted', sql(`select (select count(*) from pb.todo where dedupe = 'tg:555010077' and done_at is null) || ':' || (select status from pb.lead where id = '${lead}')`) === '0:contacted');
  ok('a door write is in the audit log and the chain verifies', sql(`select (count(*) > 0) and app.audit_chain_ok() from pb.audit_log where action = 'staff_do' and target_id = 'inbox_reply'`) === 't');
  const amyId = sql(`select id from pb.cardholder where email = 'amy@example.test'`);
  page = await get(`/staff/cardholders/${amyId}`);
  ok('staff see the support message and no card data', page.body.includes('Smoke: my top-up has not arrived.') && !/•••• •••• ••••/.test(page.body));
  await submit(`/staff/cardholders/${amyId}`, page.body, (f) => f.includes('value="cardholder_reply"'), { body: 'It has arrived now.' });
  ok('a staff reply is saved and emailed in the brand theme', sql(`select count(*) from pb.notification_outbox where code = 'cardholder_support_reply' and to_address = 'amy@example.test' and html like '%Piggy</span>Bank%'`) === '1');
  // view as: an Admin sees the cardholder's pages read only, with no card data, and the database refuses every write
  x = await submit(`/staff/cardholders/${amyId}`, page.body, (f) => f.includes('View account (read only)'), {});
  ok('view as opens the account pages', x.status === 303 && (x.headers.get('location') ?? '').endsWith('/account'), `${x.status}`);
  let va = await get('/account');
  ok('the view is marked read only, shows the person and hides the card', va.body.includes('Read-only view') && va.body.includes('amy@example.test') && va.body.includes('Card data is hidden') && !/•••• •••• ••••/.test(va.body) && !va.body.includes('id="sup"'));
  va = await get('/account/concierge');
  const before = sql(`select count(*) from pb.concierge_request`);
  x = await submit('/account/concierge', va.body, (f) => f.includes('name="offer"'), { note: 'written in view as' });
  ok('a write in view as is refused by the database', x.body.includes('read-only view') && sql(`select count(*) from pb.concierge_request`) === before, x.body.slice(0, 120));
  ok('sign-in settings cannot be changed in view as', (await get('/account/settings')).body.includes('cannot be changed in a read-only view'));
  x = await submit('/account', (await get('/account')).body, (f) => f.includes('Leave this view'), {});
  ok('leaving the view goes back to the staff page and ends it', x.status === 303 && (x.headers.get('location') ?? '').endsWith(`/staff/cardholders/${amyId}`) && ((await get('/account')).headers.get('location') ?? '').includes('/account/sign-in') && sql(`select count(*) from pb.audit_log where action = 'view_as_start'`) === '1');
  // reminders: a request that waited goes to the business admin once; the daily summary goes to the team
  sql(`update pb.setting set value = '0' where key = 'digest_hour_utc'; insert into pb.todo (title) values ('Smoke to-do');
       insert into pb.concierge_request (cardholder_id, offer_id, business_id, note, created_at) select c.id, o.id, o.business_id, 'waiting long', now() - interval '6 hours' from pb.cardholder c, pb.offer o where c.email = 'ben2@example.test' and o.title = 'Smoke offer'`);
  const tick = await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
  await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
  ok('reminders go out once, in the brand theme', sql(`select (select count(*) from pb.notification_outbox where code = 'business_request_waiting' and to_address = 'biz@example.test' and html like '%Piggy</span>Bank%') || ':' || (select count(*) from pb.notification_outbox where code = 'staff_daily_digest' and to_address = 'owner@example.test')`) === '1:1');
  ok('the tick runs its jobs', tick.status === 200 && JSON.parse(tick.body).jobs.length >= 3, tick.body.slice(0, 200));

  // roles and suspension, decided by the database on every request
  ok('the owner session is live', (await get('/admin')).status === 200);
  sql(`update pb.staff set role = 'support' where email = 'owner@example.test'`);
  ok('a support role is kept out of Admin', (await get('/admin/settings')).status === 307);
  ok('a support role still has the staff portal', (await get('/staff/leads')).status === 200);
  sql(`update pb.staff set role = 'super_admin' where email = 'owner@example.test'`);
  sql(`update pb.staff set status = 'suspended' where email = 'owner@example.test'`);
  const out = await get('/staff');
  ok('a suspended person loses access on the next request', out.status === 307 && (out.headers.get('location') ?? '').includes('/sign-in'), String(out.status));
} catch (e) { failed++; console.log(`FAIL smoke stopped: ${e.stack ?? e}`); console.log(log.slice(-1500)); }

stop();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
