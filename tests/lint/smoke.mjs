#!/usr/bin/env -S node --experimental-strip-types --no-warnings
// Smoke, SEO audit and end-to-end against the real standalone build and a fresh database, with no browser:
//   1. every public page answers 200 with one h1; a missing page answers 404; private pages are closed
//   2. the kit SEO audit over the sitemap (titles, descriptions, canonicals, JSON-LD, robots, orphans, soft 404)
//   3. every page is offered to search: pages with few facts too, and random addresses of every sitemap file answer, say index and name themselves
//   4. Telegram: the button makes a token, the webhook refuses a wrong secret, /start makes one lead tied to the visit
//   5. staff sign-in with password and TOTP through the real forms, a reply from the inbox reaches the (fake) bot,
//      every portal page renders for the role, and a suspended person is out on the next request
// Needs: `next build` done, PB_PGURL (a superuser URL on a Postgres you run), PORT (default 3109).
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { runAudit } from '@almash/kit/src/seo/audit.ts';
import { rankItems } from '@almash/kit/src/search/rank.ts';
import { codeAt } from '@almash/kit/src/auth/totp.ts';
import { hashPassword } from '../../src/lib/auth/password.ts';
import { accountFlows, accountLayout } from './account-smoke.mjs';
import { signSid } from '../../src/lib/auth/cookie.ts';
import { botLife } from './bot-life.mjs';
import { ADMIN_PAGES, GROWTH_PAGES, STAFF_PAGES, STAFF_POPUPS, crawl, openBrowser, popups } from './portal-crawl.mjs';
import { lists } from './lists.mjs';
import { staffTools } from './staff-tools.mjs';
import { signMediaToken } from '../../src/integrations/social/media.ts';

const ROOT = new URL('../..', import.meta.url).pathname;
const ADMIN = process.env.PB_PGURL ?? 'postgresql://postgres@127.0.0.1:55409/postgres';
const PORT = process.env.PORT ?? '3109';
const BASE = `http://${process.env.PB_SMOKE_HOST ?? '127.0.0.1'}:${PORT}`;   // a browser makes passkeys for a name, never for a number: PB_SMOKE_HOST=localhost to try them by hand
const DB = process.env.PB_SMOKE_DB ?? 'pb_smoke';   // its own name per run, so two runs can share one Postgres
const DB_ADMIN = `${ADMIN.replace(/\/[^/]*$/, '')}/${DB}`;
const u = new URL(ADMIN);
const DB_APP = `postgresql://pb_server@${u.host}/${DB}`;
const WEBHOOK_SECRET = randomBytes(24).toString('hex'), TICK_SECRET = randomBytes(24).toString('hex');
const PASSWORD = `smoke-${randomBytes(9).toString('hex')}`;
const PARTNER_KEY = `partner-${randomBytes(12).toString('hex')}`;
const TG_LOG = join(tmpdir(), `pb-smoke-telegram-${process.pid}.jsonl`);   // what the fake Telegram was asked to do
const ISSUER_SECRET = randomBytes(32).toString('hex');
const COOKIE_SECRET = randomBytes(32).toString('base64');

let failed = 0, passed = 0, pdfs = {};
const ok = (name, cond, detail = '') => { if (cond) passed++; else { failed++; console.log(`FAIL ${name} ${detail}`); } };
const sql = (q) => execFileSync('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', DB_ADMIN, '-c', q], { encoding: 'utf8' }).trim();
// The run looks at every page as each role with one account. The database refuses to leave the team without a super admin, so the trigger is off for this one statement.
const ownerIs = (role) => sql(`set session_replication_role = replica; update pb.staff set role = '${role}', extra_roles = '{}' where email = 'owner@example.test'`);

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
     insert into pb.pay_address (token, network, address) values ('USDT', 'trc20', 'TEST-RECEIVING-ADDRESS-000001');
     insert into pb.referral_partner (code, name, rate_pct, key_hash) values ('smoke1', 'Smoke Partner', 10, encode(public.digest('${PARTNER_KEY}', 'sha256'), 'hex'));
     insert into pb.lead (email, consent_marketing, source, form) values ('news@example.test', true, 'form', 'contact');`);

// ---------------------------------------------------------------- server
if (!existsSync(`${ROOT}.next/standalone/server.js`)) { console.error('run `next build` first'); process.exit(2); }
cpSync(`${ROOT}.next/static`, `${ROOT}.next/standalone/.next/static`, { recursive: true });
cpSync(`${ROOT}public`, `${ROOT}.next/standalone/public`, { recursive: true });
const OFFLINE = process.env.PB_OFFLINE_TURNSTILE === '1' ? ['--import', `${ROOT}tests/lint/offline-turnstile.mjs`] : [];
// the made-up server's own settings, thrown away with it (PB_SMOKE_HOLD writes them down, so that a copy of it can run elsewhere)
const SETTINGS = { NODE_ENV: 'production', PORT, HOSTNAME: '127.0.0.1',
  APP_URL: BASE, DATABASE_URL: DB_APP, DATA_BACKEND: 'postgres', PB_FAKE_INTEGRATIONS: '1', PB_DEV_INSECURE_COOKIE: '1',
  PB_COOKIE_SECRET: COOKIE_SECRET, PB_IP_SALT: randomBytes(32).toString('base64'), PB_KEY_ENC: randomBytes(32).toString('base64'),
  TELEGRAM_WEBHOOK_SECRET: WEBHOOK_SECRET, PB_FAKE_TELEGRAM_LOG: TG_LOG, TICK_SECRET, ISSUER_WEBHOOK_SECRET: ISSUER_SECRET,
  // Cloudflare's published Turnstile test keys: they pass only the dummy token below, so the forms run with the bot check on, as in production
  TURNSTILE_SITE_KEY: '1x00000000000000000000AA', TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA' };
const server = spawn('node', [...OFFLINE, 'server.js'], { cwd: `${ROOT}.next/standalone`, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...SETTINGS } });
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
  if (!fd.has('cf-turnstile-response')) fd.set('cf-turnstile-response', 'XXXX.DUMMY.TOKEN.XXXX');
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return get(path, { method: 'POST', body: fd, headers: { origin: BASE } });
}

/** REQ-055: What's new and Report a bug fit a 360 px phone (kit portal-widgets-width: opens /staff at 360 and 1440 with this session, opens both dialogs). */
async function widgetsFit() {
  const out = await new Promise((res) => { let o = ''; const c = spawn('node', ['node_modules/@almash/kit/bin/portal-widgets-width.mjs', '--page', '/staff'], { cwd: ROOT, env: { ...process.env, BASE_URL: BASE, PORTAL_COOKIE: cookie() } }); c.stdout.on('data', (d) => { o += d; }); c.stderr.on('data', (d) => { o += d; }); c.on('close', (code) => res({ code, o })); });
  return out;
}

try {
  // ---------------------------------------------------------------- 1. pages
  const health = JSON.parse((await get('/api/health')).body);
  ok('health is ok and the schema matches', health.ok === true && health.schema === health.db_schema, JSON.stringify(health));
  const PUBLIC = ['/', '/how-it-works', '/fees', '/faq', '/answers', '/answers/crypto-card-in-telegram', '/about', '/guide', '/contact', '/play', '/careers', '/careers/support-agent', '/legal/privacy', '/legal/terms', '/legal/cancellation', '/legal/cookies', '/status', '/transparency', '/support', '/cardholder-terms', '/rewards-terms', '/freeze-policy', '/delete-account', '/spend', '/spend/usdt', '/spend/usdt/trc20', '/compare', '/reviews', '/search', '/search?q=fees'];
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
  ok('an SEO tool reads the public pages (no crawler is refused)', (await get('/', { headers: { 'user-agent': 'AhrefsBot/7.0' } })).status === 200);
  ok('a crawler cannot fetch a portal page', (await get('/staff', { headers: { 'user-agent': 'Googlebot/2.1' } })).status === 403);
  ok('the IndexNow key file is served', (await get('/indexnow.txt')).body === '0123456789abcdef0123456789abcdef');
  const feed = JSON.parse((await get('/careers/feed.json')).body);
  ok('the careers feed has exactly the contract shape and no pay field', JSON.stringify(Object.keys(feed)) === '["roles","updated_at"]' && feed.roles.length === 1 && JSON.stringify(Object.keys(feed.roles[0])) === '["id","title","business","type","location","summary","apply_url"]' && feed.roles[0].business === 'piggybank' && feed.roles[0].apply_url === `${BASE}/careers/support-agent` && !JSON.stringify(feed).match(/salary|pay/i));
  ok('/app sends a stranger home and the link files wait for their ids', (await get('/app')).headers.get('location') === `${BASE}/` && (await get('/.well-known/assetlinks.json')).status === 404 && (await get('/.well-known/apple-app-site-association')).status === 404);
  ok('the share image is a PNG (REQ-090)', (await fetch(BASE + '/og?title=Test')).headers.get('content-type') === 'image/png');
  ok('llms.txt lists the pages', (await get('/llms.txt')).body.includes('/how-it-works'));

  // ---------------------------------------------------------------- 2. SEO audit
  // the audit reads whole files, so it gets the site's own pages and the first files; sitemap-check below draws from every kind of file
  const few = async (p) => { const r = await get(p); let n = 0; return p === '/sitemap.xml' ? { ...r, body: r.body.replace(/<sitemap>[\s\S]*?<\/sitemap>\s*/g, (x) => (n++ < 2 ? x : '')) } : r; };
  const audit = await runAudit({ base: BASE, siteTypes: ['Organization', 'WebSite'], noindexPaths: ['/sign-in', '/unsubscribe', '/search'], mustDisallow: ['/admin', '/staff', '/api/'],
    rulesFor: (p) => (p === '/' ? {} : { requireTypes: ['BreadcrumbList'] }), fetcher: few });
  for (const p of audit.problems) console.log(`FAIL seo ${p.where}  ${p.message}`);
  failed += audit.problems.length;
  ok('the audit read the sitemap pages', audit.pages >= 16, `${audit.pages} pages`);

  // ---------------------------------------------------------------- 3. every page is offered to search (platform REQ-112)
  const map = (await get('/sitemaps/pages.xml')).body;
  const offered = (r, p) => r.status === 200 && !/content="noindex/.test(r.body) && r.body.includes(`<link rel="canonical" href="${BASE}${p}"`);
  const full = await get('/spend/usdt/trc20'), short = await get('/spend/usdt');
  ok('a page with its facts is offered and shows them, with FAQ JSON-LD', offered(full, '/spend/usdt/trc20') && full.body.includes('test value trc20 8') && full.body.includes('FAQPage'));
  ok('a page with few facts is offered too', offered(short, '/spend/usdt'));
  ok('both are in the sitemap', map.includes(`${BASE}/spend/usdt/trc20</loc>`) && map.includes(`${BASE}/spend/usdt</loc>`));
  { const idx = (await get('/sitemap.xml')).body, f1 = (await get('/sitemaps/spend-1.xml')).body, robots = (await get('/robots.txt')).body;
    ok('/sitemap.xml is an index with the pages file first and the strongest grid files next', idx.includes('<sitemapindex') && idx.indexOf('/sitemaps/pages.xml') > 0 && idx.indexOf('/sitemaps/pages.xml') < idx.indexOf('/sitemaps/crypto-1.xml') && idx.includes('/sitemaps/spend-1.xml'));
    ok('robots.txt names every index', robots.includes(`${BASE}/sitemap.xml`) && robots.includes(`${BASE}/sitemaps/index-2.xml`) && (await get('/sitemaps/index-2.xml')).status === 200, robots.slice(-200));
    ok('a file that is not there answers 404', (await get('/sitemaps/spend-999999.xml')).status === 404);
    for (const [p, words] of [['/spend/usdt/trc20/for/travel', 'Travel with the card'], ['/spend/usdt/trc20/at/groceries', 'Paying for groceries'], ['/spend/usdt/for/travel', 'Travel']]) { const r = await get(p); ok(`${p} is offered and listed`, offered(r, p) && r.body.includes(words) && f1.includes(`${BASE}${p}</loc>`), String(r.status)); }
    for (const p of ['/spend/usdt/trc20/in/canada', '/spend/usdt/trc20/in/canada-ontario-toronto', '/in/canada', '/in/canada-ontario-toronto', '/in/canada-alberta-acadia', '/in/antarctica']) { const r = await get(p); ok(`${p} is offered and says the card is offered worldwide`, offered(r, p) && r.body.includes('offered worldwide'), String(r.status)); }
    ok('a wrong order, an unknown category or an unknown place answers 404', (await get('/spend/usdt/trc20/in/canada/for/travel')).status === 404 && (await get('/spend/usdt/trc20/at/nope')).status === 404 && (await get('/spend/usdt/trc20/in/atlantis')).status === 404);
    { const pm = (await get('/sitemaps/places-1.xml')).body, cut = await get('/in/canada-alberta-alberta-park-industrial'); ok('a place outside the grid is redirected to its province and not listed', pm.includes('/in/canada-alberta-acadia</loc>') && cut.status === 308 && new URL(cut.headers.get('location') ?? '', BASE).pathname === '/in/canada-alberta' && !pm.includes('/in/canada-alberta-alberta-park-industrial</loc>')); }
    const o = await new Promise((res) => { let out = ''; const c = spawn('node', ['node_modules/@almash/kit/bin/sitemap-check.mjs', BASE, '--per-kind=5']); c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; }); c.on('close', (code) => res({ code, out })); });
    const bot = { headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' } }, shut = [];
    for (const f of [...(await get('/sitemap.xml')).body.matchAll(/\/sitemaps\/([a-z-]+)-1\.xml</g)]) { const u = /<loc>([^<]+)<\/loc>/.exec((await get(`/sitemaps/${f[1]}-1.xml`)).body)[1].replace(BASE, ''), r = await get(u, bot); if (r.status !== 200) shut.push(`${u} ${r.status}`); }
    ok('a search engine opens a page of every kind of sitemap file', shut.length === 0, shut.join(', '));
    { const old = await get('/sitemaps/places.xml'); ok('the former places file leads to its new name', old.status === 308 && old.headers.get('location')?.endsWith('/sitemaps/places-1.xml'), `${old.status} ${old.headers.get('location')}`); }
    ok('random sitemap addresses all answer, say index and name themselves', o.code === 0, o.out.slice(-2500)); }
  ok('programmatic pages are cacheable at the edge', (full.headers.get('cache-control') ?? '').includes('s-maxage=86400'));

  // ---------------------------------------------------------------- 4. the public site (REQ-073, REQ-082)
  { const text = async (p) => (await get(p)).body, list = map.match(/<loc>[^<]+/g).map((l) => l.slice(5 + BASE.length) || '/');
    // every page of the sitemap is three clicks from the home page at most (one page of each big family is opened, not all of them)
    { const depth = new Map([['/', 0]]), opened = new Set(); let now = ['/'];
      for (let n = 0; n < 3; n++) { const next = [];
        for (const p of now) { const fam = /^\/(in|crypto|spend|guides|answers|compare\/networks|crypto-list)\/./.exec(p)?.[1]; if (fam && fam !== 'crypto-list') { if (opened.has(fam)) continue; opened.add(fam); }
          for (const m of (await text(p)).matchAll(/<a\b[^>]*href="(\/[^"#?]*)/g)) { const h = m[1].replace(/\/$/, '') || '/'; if (!depth.has(h) && !/^\/(go|api|account)\//.test(h)) { depth.set(h, n + 1); next.push(h); } } }
        now = next; }
      const lost = list.filter((p) => !depth.has(p)); ok('every page of the sitemap is within three clicks of the home page', list.length > 40 && lost.length === 0, `${list.length} pages, not reached: ${lost.slice(0, 8).join(' ')}`); }
    const home = await text('/'), fees = await text('/fees');
    ok('the live fee, the tiers, a sign-in link and the status page are on the home page', home.includes('4%') && ['Piglet', 'Truffle', 'Vault'].every((t) => home.includes(t)) && home.includes('href="/account/sign-in"') && home.includes('href="/status"'));
    ok('the fees page shows the fee, a worked sum and the tier prices from the database', ['4%', '$1,041.67', '$99 a year', '$799 once', 'No FX fees'].every((t) => fees.includes(t)) && !fees.includes('being confirmed'));
    for (const p of ['/tiers', '/vault', '/concierge', '/refer', '/guides', '/crypto', '/in', '/crypto/bitcoin', '/crypto/shiba-inu']) { const r = await get(p); ok(`${p} answers 200, one h1, indexable`, r.status === 200 && (r.body.match(/<h1[\s>]/g) ?? []).length === 1 && !/content="noindex/.test(r.body) && list.concat(['/crypto/bitcoin', '/crypto/shiba-inu']).includes(p)); }
    // places without the card: no promise, no index, no list, whatever the shape of the address
    const places = (await get('/sitemaps/places-1.xml')).body, countriesPage = await text('/in');
    for (const p of ['/in/cuba', '/in/iran', '/in/north-korea', '/in/syria', '/in/ukraine-crimea', '/in/ukraine-donetsk', '/in/ukraine-luhansk', '/crypto/bitcoin/in/iran', '/spend/usdt/trc20/in/cuba', '/compare/networks/usdt/erc20-vs-trc20/in/syria']) { const r = await get(p), s = p.split('/').pop();
      ok(`${p} says the card is not offered there and stays out of search`, r.status === 200 && r.body.includes('data-testid="not-offered"') && /content="noindex/.test(r.body) && !r.body.includes('rel="canonical"') && !/offered worldwide, and that includes/.test(r.body) && !places.includes(`/in/${s}</loc>`) && !countriesPage.includes(`href="/in/${s}"`), `${r.status}`); }
    ok('no grid sitemap lists a place without the card, and Ukraine names its exceptions', !/\/in\/(cuba|iran|north-korea|syria)</.test((await get('/sitemaps/spend-near-1.xml')).body) && /except Crimea/.test(await text('/in/ukraine')));
    // guides
    const guides = [...(await text('/guides')).matchAll(/href="(\/guides\/[a-z0-9-]+)"/g)].map((m) => m[1]).filter((v, i, a) => a.indexOf(v) === i); ok('eight guides are listed', guides.length === 8, guides.join(' '));
    for (const g of guides) { const b = await text(g), main = b.slice(b.indexOf('<main'), b.indexOf('</main>')).replace(/<script[\s\S]*?<\/script>/g, ''); ok(`${g} has its figures filled, article data and an honest date`, !/\{[a-z_0-9]+\}/.test(main) && b.includes('"@type":"Article"') && b.includes('"dateModified"') && map.includes(`${BASE}${g}</loc><lastmod>`), /\{[a-z_0-9]+\}/.exec(main)?.[0]); }
    ok('no sitemap date is the time of the request', (await new Promise((r) => { setTimeout(r, 1200); }), await get(`/sitemaps/pages.xml?again=1`)).body === map);
    ok('a coin page says yes or what to swap into', (await text('/crypto/bitcoin')).includes('Yes, Bitcoin tops up the card') && (await text('/crypto/shiba-inu')).includes('Swap Shiba Inu first'));
    ok('ATM keeps its capitals in a heading', (await text('/spend/usdt/trc20/for/atm')).includes('ATM') && !(await text('/spend/usdt/trc20/for/atm')).includes('aTM'));
    // icons, manifest, security contact, share images
    for (const [p, type] of [['/favicon.ico', /icon/], ['/apple-touch-icon.png', /png/], ['/icon-192.png', /png/], ['/icon-512.png', /png/], ['/icon-maskable-512.png', /png/], ['/icon.svg', /svg/], ['/og?v=fees', /image\/png/], ['/og?v=vault', /image\/png/]]) { const r = await fetch(BASE + p); ok(`${p} is served`, r.status === 200 && type.test(r.headers.get('content-type') ?? ''), `${r.status} ${r.headers.get('content-type')}`); }
    const man = JSON.parse(await text('/manifest.webmanifest')); ok('the manifest names the app and its icons', man.icons.length === 4 && man.start_url === '/app' && home.includes('rel="manifest"') && home.includes('rel="apple-touch-icon"'));
    const sec = await get('/.well-known/security.txt'); ok('security.txt has a contact and an end date within a year', sec.status === 200 && /^Contact: \S+/m.test(sec.body) && Date.parse(/Expires: (\S+)/.exec(sec.body)?.[1] ?? '') > Date.now() + 300 * 86_400_000);
    // the words people type
    const idx = JSON.parse(await text('/api/search/index')).items; for (const q of ['bitcoin', 'tiers', 'vault', 'greece', 'referral', 'sign in', 'apple pay', 'usdt fees']) ok(`the site search knows "${q}"`, rankItems(idx, q).length > 0);
    ok('the coin finder answers by symbol', JSON.parse(await text('/api/search/coins?q=sol')).items[0]?.path === '/crypto/solana');
    // the phone app gets the same pages
    const app = async (p) => (await get(`/api/m/v1/page/${p}`, { headers: { 'x-pb-build': '9999' } })).body;
    for (const p of ['tiers', 'vault', 'concierge', 'refer', 'guides', 'guides/card-tiers-explained', 'fees', 'faq', 'compare']) { const b = JSON.parse(await app(p)); ok(`the app gets /${p}`, (b.data ?? b).status === 'ok' && !/\{[a-z_0-9]+\}/.test(JSON.stringify((b.data ?? b).blocks.map((y) => y.text ?? ''))), JSON.stringify(b).slice(0, 160)); }
    ok('the app says so too where the card is not offered', /not offered in Cuba/.test(await app('in/cuba')) && /not offered in Iran/.test(await app('crypto/bitcoin/in/iran'))); }
  { // the same site in a browser: things a request cannot see
    const { chromium } = createRequire(import.meta.url)('playwright');
    const browser = await chromium.launch(process.env.PB_CHROMIUM ? { executablePath: process.env.PB_CHROMIUM } : {});
    const open = async (w, h, path, o = {}) => { const c = await browser.newContext({ viewport: { width: w, height: h }, userAgent: UA, hasTouch: w < 900, isMobile: w < 900, ...o }); if (o.cookies !== false) await c.addCookies([{ name: 'pb_c', value: '1', url: BASE }]); const p = await c.newPage(); await p.goto(BASE + path, { waitUntil: 'load' }); if (o.javaScriptEnabled !== false) await p.waitForTimeout(900); return p; };
    const box = (p, s) => p.locator(s).first().boundingBox();
    let p = await open(1440, 900, '/fees'), b = await box(p, '.chat-open');
    ok('on a computer the chat button is fixed at the bottom right', !!b && b.x > 1100 && b.y > 780 && b.y + b.height <= 900, JSON.stringify(b));
    ok('the header of a computer has the menu and sign-in, on one line', await p.locator('.head-in').isVisible() && (await box(p, '.site-head')).height < 90);
    await p.locator('.chat-open').click(); await p.locator('.chat textarea').waitFor();
    ok('the chat takes the focus, and Escape closes it and gives the focus back', await p.evaluate(() => document.activeElement?.tagName === 'TEXTAREA') && (await p.keyboard.press('Escape'), await p.waitForTimeout(200), await p.evaluate(() => !document.querySelector('.chat') && document.activeElement?.classList.contains('chat-open'))));
    await p.locator('.head-cta a').click(); ok('on a computer the bot button opens a panel with a code to scan', await p.locator('.botp img').waitFor({ timeout: 5000 }).then(() => true, () => false)); await p.context().close();
    for (const w of [320, 375, 768]) for (const path of ['/fees', '/contact', '/faq', '/crypto/bitcoin']) { p = await open(w, 800, path); const m = await p.evaluate(() => { const h = document.querySelector('main h1').getBoundingClientRect(); return { left: h.left, over: document.documentElement.scrollWidth - innerWidth }; }); ok(`${path} at ${w}px keeps a side margin and does not scroll sideways`, m.left >= 14 && m.over <= 0, JSON.stringify(m)); await p.context().close(); }
    p = await open(375, 800, '/faq');
    await p.locator('.nav-phone > summary').click(); const was = await p.locator('.nav-phone[open]').count(); await p.keyboard.press('Escape'); const esc = await p.locator('.nav-phone[open]').count();
    await p.locator('.nav-phone > summary').click(); await p.waitForTimeout(400); await p.mouse.click(4, 790); await p.waitForTimeout(100); const away = await p.locator('.nav-phone[open]').count();
    await p.locator('.nav-phone > summary').click(); await p.waitForTimeout(200);
    ok('each group of the phone menu is one full row, and the menu is as wide as the screen', await p.evaluate(() => { const w = document.querySelector('.nav-phone__panel').getBoundingClientRect().width, g = [...document.querySelectorAll('.nav-phone__panel summary')].map((e) => e.getBoundingClientRect()); return w === innerWidth && g.length === 3 && g.every((r) => r.width > 200 && r.height >= 40); })); await p.keyboard.press('Escape');
    ok('the phone menu opens, and closes on Escape and on a tap outside', was === 1 && esc === 0 && away === 0, `${was} ${esc} ${away}`);
    const small = await p.evaluate(() => [...document.querySelectorAll('.site-foot a, .site-foot button, .crumbs a, .faq summary, .dock a, .dock button, .nav-phone summary, .site-head button')].filter((e) => { const r = e.getBoundingClientRect(); return r.height > 0 && r.height < 43.5 && !e.closest('p'); }).map((e) => `${e.textContent.trim().slice(0, 20)} ${e.getBoundingClientRect().height}`));
    ok('links and buttons a finger uses are 44 pixels high', small.length === 0, small.slice(0, 5).join('; ')); 
    for (let i = 0, end = -1; i < 25; i++) { const h = await p.evaluate(() => { scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }); return document.body.scrollHeight; }); await p.waitForTimeout(200); if (h === end && await p.evaluate(() => innerHeight + scrollY >= document.body.scrollHeight - 1)) break; end = h; }   // sections drawn late make the page longer
    ok('the bar at the foot of a phone never covers the end of the page', await p.evaluate(() => document.querySelector('.foot-legal').getBoundingClientRect().bottom <= document.querySelector('.dock').getBoundingClientRect().top)); await p.context().close();
    p = await open(320, 760, '/fees'); await p.locator('.head-search button').click(); await p.locator('.aksr__input').fill('bitcoin');
    ok('at 320px the search dialog fits the screen and finds a coin at once', await p.locator('.aksr__opt').first().waitFor({ timeout: 5000 }).then(() => true, () => false) && await p.evaluate(() => [...document.querySelectorAll('.aksr__close, .aksr__foot, .aksr__opt')].every((e) => e.getBoundingClientRect().right <= innerWidth))); await p.locator('.aksr__close').click();
    await p.locator('.chat-open').click(); await p.locator('.chat textarea').waitFor(); ok('on a phone the chat is as wide as the screen', (await box(p, '.chat')).width === 320); await p.context().close();
    p = await open(1440, 900, '/', { javaScriptEnabled: false }); ok('with scripts off the home page shows its card, chat and sections', await p.evaluate(() => [...document.querySelectorAll('.hs-card, .hc-quote, .band h2, .tier3-c')].length > 10 && [...document.querySelectorAll('.hs-card, .hc-quote, .band h2, .tier3-c')].every((e) => getComputedStyle(e).visibility === 'visible' && e.getBoundingClientRect().height > 10))); await p.context().close();
    p = await open(1440, 900, '/', { reducedMotion: 'reduce' }); ok('with reduced motion the whole chat is there at once', await p.evaluate(() => [...document.querySelectorAll('.hc-msg')].length === 4 && [...document.querySelectorAll('.hc-msg')].every((e) => getComputedStyle(e).opacity === '1')));
    await p.locator('.hs-tier').nth(2).click(); ok('the tier switch changes the card, and Enter turns it over', await p.locator('.hs-card .pc-front.pc--vault').count() === 1 && (await p.locator('.hs-card .pc').focus(), await p.keyboard.press('Enter'), await p.locator('.hs-card .pc.is-back').count() === 1));
    await p.locator('.calc input[inputmode="decimal"]').first().fill('250'); ok('the calculator works out a new amount', (await p.locator('.calc-big b').first().textContent()) === '$260.42'); await p.context().close();
    p = await open(375, 800, '/contact'); await p.locator('main form button[type="submit"], main form button:not([type="button"])').first().click(); await p.waitForTimeout(300);
    ok('a form that cannot send says why for each field and marks it', await p.evaluate(() => /Email: \w+/.test(document.querySelector('main form [role="alert"]')?.textContent ?? '') && document.querySelector('main form [aria-invalid="true"]') !== null), await p.locator('main form [role="alert"]').textContent().catch(() => 'none')); await p.context().close();
    p = await open(375, 800, '/no-such-page'); ok('a missing page has the header, the footer and a search box', await p.evaluate(() => ['[data-testid="site-404"]', '.site-head', '.site-foot', '.nf form[action="/search"] input'].every((q) => document.querySelector(q)?.getBoundingClientRect().height > 10))); await p.context().close();
    p = await open(1440, 900, '/in'); await p.locator('.fbox input').fill('greec'); ok('the country box narrows the list', await p.locator('#countries li:visible').count() === 1);
    await p.goto(`${BASE}/crypto`); await p.waitForTimeout(700); await p.locator('.fbox input').fill('shiba'); ok('the coin box finds a coin', await p.locator('.cfind a').first().waitFor({ timeout: 4000 }).then(() => true, () => false)); await p.context().close();
    p = await open(375, 800, '/play', { reducedMotion: 'reduce' }); await p.getByTestId('rn-start').click(); for (let i = 0; i < 12 && await p.locator('.rn-coin').count(); i++) { const net = await p.locator('.rn-coin > span:last-child').evaluate((e) => e.textContent.split(' on ')[1]); await p.locator('.rn-lane', { hasText: net }).first().click(); }
    ok('the free game can be played without motion, and right lanes score', Number(await p.locator('.rn-bar b').first().textContent()) >= 12, await p.locator('.rn-bar').textContent()); await p.context().close();
    await browser.close(); }

  // no SEO text runs off the side of the screen (kit seo-overflow, owner Dec 6): the sitemap pages at 375 and 1440, kit board included
  // (async: the server's output pipe must keep draining while the check runs, or the server blocks on a full pipe)
  { const r = await new Promise((done) => { let out = ''; const c = spawn('node', ['node_modules/@almash/kit/bin/seo-overflow.mjs', '--per-shape', '2', '--max-pages', '40', '--max-files', '4', '--scope', '.page'], { cwd: ROOT, env: { ...process.env, BASE_URL: BASE } }); c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; }); c.on('close', (status) => done({ status, out })); });
    if (r.status !== 0) console.log(r.out.split('\n').slice(-25).join('\n'));
    ok('no SEO page runs off the side of the screen', r.status === 0); }
  { const o = await new Promise((res) => { let out = ''; const c = spawn('node', ['node_modules/@almash/kit/bin/float-overlap.mjs', '--wait', '4'], { cwd: ROOT, env: { ...process.env, BASE_URL: BASE } }); c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; }); c.on('close', (code) => res({ code, out })); });
    ok('floating parts never overlap: game popup, chat, help', o.code === 0, o.out.slice(0, 2500)); }
  { const o = await new Promise((res) => { let out = ''; const c = spawn('node', ['node_modules/@almash/kit/bin/page-width.mjs', '--max', '40'], { cwd: ROOT, env: { ...process.env, BASE_URL: BASE } }); c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; }); c.on('close', (code) => res({ code, out })); });
    ok('no page scrolls sideways at 375 or 1440', o.code === 0, o.out.slice(0, 2500)); }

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
  // the live map (REQ-112): a page view with the place the network names, then a sign of life
  const V = jar.get('pb_v'), reading = (kind) => get('/api/track', { method: 'POST', body: JSON.stringify({ kind, path: '/faq?x=1', referrer: 'https://www.google.com/' }), headers: { cookie: `pb_v=${V}`, 'content-type': 'application/json', origin: BASE, 'cf-ipcountry': 'CA', 'cf-region-code': 'QC', 'cf-ipcity': Buffer.from('Montréal').toString('latin1'), 'cf-iplatitude': '45.5019', 'cf-iplongitude': '-73.5674' } });
  for (const kind of ['page_view', 'beat']) await reading(kind);
  ok('one lead, linked to the visit that clicked', sql(`select count(*) || ':' || bool_and(visitor = '${jar.get('pb_v')}') from pb.lead where telegram_user_id = 555010077`) === '1:true');
  ok('the visit, the click and the start are signals of that visitor', sql(`select count(distinct kind) from pb.visitor_signal where visitor = '${jar.get('pb_v')}' and kind in ('fees_view','page_view','telegram_click','bot_start')`) === '3');
  ok('the welcome went out through the bot', sql(`select send_status from pb.tg_message where chat_id = 555010077 and direction = 'out' and auto`) === 'sent');
  await hook({ ...update, update_id: 9002, message: { ...update.message, message_id: 2, text: 'How do I top up?' } }, WEBHOOK_SECRET);

  // ---------------------------------------------------------------- 4b. cardholder portal (test issuer)
  ok('the account page sends a stranger to its sign-in', ((await get('/account')).headers.get('location') ?? '').includes('/account/sign-in'));
  for (const p of ['/account/cards', '/account/topup', '/account/rewards']) { const r = await get(p); ok(`${p} answers a real 307 to sign-in for a stranger`, r.status === 307 && (r.headers.get('location') ?? '').includes('/account/sign-in'), String(r.status)); }
  for (const p of ['/status', '/transparency']) { const r = await get(p); ok(`${p} is public and answers 200`, r.status === 200 && (r.body.match(/<h1[\s>]/g) ?? []).length === 1, String(r.status)); }
  // REQ-083: the status page tells only what was checked, and people can ask for incident emails (a click on a button confirms, opening the link does not)
  {
    const sec = await get('/.well-known/security.txt');
    ok('security.txt names a contact and a date ahead', sec.status === 200 && /^Contact: mailto:\S+@\S+$/m.test(sec.body) && new Date(/^Expires: (.+)$/m.exec(sec.body)?.[1] ?? 0) > new Date(Date.now() + 30 * 86400e3), sec.body);
    await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
    const st = await get('/status');
    ok('the status page lists every part with a checked state', (st.body.replace(/<script[\s\S]*?<\/script>/g, '').match(/status-dot status-dot--/g) ?? []).length === Number(sql(`select count(*) from pb.status_component`)) && Number(sql(`select count(*) from pb.status_component where checked_at is not null`)) >= 11, sql(`select string_agg(key || ':' || status || ':' || (checked_at is not null), ' ') from pb.status_component`));
    ok('no Telegram channel is claimed while none is set', !/Telegram channel/.test(st.body));
    await submit('/status', st.body, (x) => x.includes('id="status-email"'), { email: 'watch@example.test' });
    const mailTo = (code, to) => sql(`select html from pb.notification_outbox where code = '${code}' and to_address = '${to}' order by created_at desc limit 1`).replace(/&amp;/g, '&');
    const linkIn = (h) => (/href="[^"]*(\/status\/updates\?[^"]+)"/.exec(h)?.[1] ?? '/status/updates?do=missing');
    const cl = linkIn(mailTo('status_confirm', 'watch@example.test')), cp = await get(cl);
    ok('opening the link in the email confirms nothing yet', cp.body.includes('Yes, send me updates') && sql(`select count(*) from pb.status_sub where confirmed_at is not null`) === '0');
    await submit(cl, cp.body, (x) => x.includes('name="do"'), {});
    ok('the button on that page does', sql(`select count(*) from pb.status_sub where email = 'watch@example.test' and confirmed_at is not null`) === '1');
    ok('a changed link is refused', (await get(cl.replace('watch', 'other'))).body.includes('This link is not valid'));
    sql(`select app._incident('concierge', 'Concierge answers are late', 'minor', 'We are catching up.', null, false)`);
    await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
    const im = mailTo('status_incident', 'watch@example.test'), sl = linkIn(im);
    ok('an incident goes to the people who asked, with a stop link', im.includes('Concierge answers are late') && sl.includes('do=stop'), im.slice(0, 80));
    await submit(sl, (await get(sl)).body, (x) => x.includes('name="do"'), {});
    ok('the stop link takes the address off the list', sql(`select count(*) from pb.status_sub`) === '0');
    ok('the incident is on the status and the transparency page', (await get('/status')).body.includes('Concierge answers are late') && (await get('/transparency')).body.includes('Concierge answers are late'));
    sql(`select app._incident_update((select id from pb.incident where title = 'Concierge answers are late'), 'resolved', 'All answered.', null)`);
  }
  ok('a missing card page answers a real 404', (await get('/spend/no-such-coin')).status === 404);
  const signInAs = async (email) => {
    for (const k of [...jar.keys()]) if (k.startsWith('pb_acct')) jar.delete(k);
    const f = await get('/account/sign-in');
    await submit('/account/sign-in', f.body, (x) => x.includes('name="email"'), { email });
    const link = /href="[^"]*(\/account\/verify\?t=[A-Za-z0-9_-]+)"/.exec(sql(`select html from pb.notification_outbox where code = 'cardholder_magic_link' and to_address = '${email}' order by created_at desc limit 1`))?.[1];
    // opening the link changes nothing (mail scanners do it); the button on the page signs in
    const page = await get(link ?? '/account/verify?t=missing');
    const v = page.status === 200 ? await submit(link, page.body, (x) => x.includes('name="t"'), {}) : page;
    return { link, page, status: v.status, to: v.headers.get('location') ?? '' };
  };
  const amy = await signInAs('amy@example.test');
  ok('the emailed link signs the cardholder in', amy.status === 303 && amy.to.endsWith('/account'), `${amy.status} ${amy.to}`);
  ok('the page behind the link names the masked address and asks for a tap', amy.page.status === 200 && amy.page.body.includes('a***@example.test') && !amy.page.body.includes('amy@example.test') && !amy.page.body.includes('name="mine"'));
  ok('the link works once', ((await get(amy.link)).headers.get('location') ?? '').includes('link=bad'));
  let acct = await get('/account');
  ok('new terms must be accepted first', acct.body.includes('I accept the terms') && !acct.body.includes('data-testid="card"'));
  await submit('/account', acct.body, (x) => x.includes('I accept the terms'), {});
  ok('accepting the terms makes the first virtual card, waiting for the issuer', sql(`select count(*) from pb.card c join pb.cardholder h on h.id = c.cardholder_id where h.email = 'amy@example.test' and c.kind = 'virtual'`) === '1');
  await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
  acct = await get('/account');
  const amy4 = /•••• (\d{4})/.exec(acct.body)?.[1];
  ok('the cardholder sees a masked card and the balance', !!amy4 && acct.body.includes('Available') && acct.body.includes('data-testid="balance"'), acct.body.slice(0, 200));
  // digits inside a longer id or hash (a record id, a script hash) are not a card number; a real one stands alone
  // the anti-phishing footer names the CVV and the PIN in words; no field or value of them may be on the page
  ok('no full card number or security code reaches the browser', !/(?<![0-9a-f-])\d{4}[ -]?\d{4}[ -]?\d{4}[ -]?\d{4}(?![0-9a-f-])/.test(acct.body) && !/name="cvv"|"cvv"\s*:|"pin"\s*:/i.test(acct.body));
  await submit('/account', acct.body, (x) => x.includes('value="card_freeze"'), {});
  ok('freezing the card shows at once', (await get('/account/cards')).body.includes('Unfreeze'));
  ok('the freeze is sent to the issuer', sql(`select count(*) from pb.issuer_cmd where op = 'freeze'`) !== '0');
  const help = await get('/account/cases');
  await submit('/account/cases', help.body, (x) => x.includes('id="sup"'), { body: 'Smoke: my top-up has not arrived.' });
  ok('a message to support shows in the one thread on the Help page', (await get('/account/cases')).body.includes('Smoke: my top-up has not arrived.'));
  const amyJar = jar.get('pb_acct_dev');
  // a link asked for in another browser: the page warns, and the button works only with the box ticked
  { const f = await get('/account/sign-in');
    jar.delete('pb_acct_dev');
    const f2 = await get('/account/sign-in');
    await submit('/account/sign-in', f2.body, (z) => z.includes('name="email"'), { email: 'amy@example.test' });
    ok('a signed-in person skips the sign-in page', f.status === 307);
    const link = /href="[^"]*(\/account\/verify\?t=[A-Za-z0-9_-]+)"/.exec(sql(`select html from pb.notification_outbox where code = 'cardholder_magic_link' and to_address = 'amy@example.test' order by created_at desc limit 1`))?.[1];
    jar.delete('pb_lnk');
    const p1 = await get(link), no = await submit(link, p1.body, (z) => z.includes('name="t"'), {});
    ok('a browser that did not ask for the link is warned and cannot just continue', p1.body.includes('asked for in another browser') && no.status === 200 && no.body.includes('Tick the box') && !jar.has('pb_acct_dev'));
    const yes = await submit(link, p1.body, (z) => z.includes('name="t"'), { mine: 'on' });
    ok('with the box ticked the link signs in', yes.status === 303 && jar.has('pb_acct_dev'), `${yes.status}`);
    const sec = await get('/account/security');
    ok('the Security page lists both browsers by name and offers to sign one out', (sec.body.match(/Chrome on Linux/g) ?? []).length >= 2 && sec.body.includes('value="session_end"') && sec.body.includes('Passkeys') && sec.body.includes('(this one)'), String(sec.status));
    await submit('/account/security', sec.body, (z) => z.includes('value="session_end"'), {});
    ok('one browser is signed out on its own', sql(`select count(*) from pb.cardholder_session s join pb.cardholder c on c.id = s.cardholder_id where c.email = 'amy@example.test' and s.revoked_at is null`) === '1');
    sql(`update pb.cardholder_session set revoked_at = null where cardholder_id = (select id from pb.cardholder where email = 'amy@example.test')`); }
  await signInAs('ben@example.test');
  acct = await get('/account');
  await submit('/account', acct.body, (x) => x.includes('I accept the terms'), {});
  await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
  acct = await get('/account');
  ok('a second cardholder sees only their own data', !acct.body.includes('amy@example.test') && !(await get('/account/cases')).body.includes('Smoke: my top-up') && acct.body.includes('ben@example.test') && /•••• \d{4}/.test(acct.body));
  // REQ-083: a person deletes their account: typed confirm, a day, a stop, then the job erases everything personal
  {
    const mine = jar.get('pb_acct_dev'), tick = () => get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
    await signInAs('gone@example.test');
    await submit('/account', (await get('/account')).body, (x) => x.includes('I accept the terms'), {});
    await tick();
    const gone = sql(`select id from pb.cardholder where email = 'gone@example.test'`), due = () => sql(`select delete_due_at is not null from pb.cardholder where id = '${gone}'`);
    let dp = await get('/account/delete');
    await submit('/account/delete', dp.body, (x) => x.includes('id="del-confirm"'), { confirm: 'yes' });
    ok('a deletion needs the typed word', due() === 'f');
    await submit('/account/delete', dp.body, (x) => x.includes('id="del-confirm"'), { confirm: 'delete' });
    dp = await get('/account/delete');
    ok('asking shows the day and a way to stop', due() === 't' && dp.body.includes('Your account will be deleted on') && dp.body.includes('Stop the deletion'));
    await submit('/account/delete', dp.body, (x) => x.includes('name="stop"'), {});
    ok('stopping keeps the account', due() === 'f');
    dp = await get('/account/delete');
    await submit('/account/delete', dp.body, (x) => x.includes('id="del-confirm"'), { confirm: 'DELETE' });
    sql(`update pb.cardholder set delete_due_at = now() - interval '1 minute' where id = '${gone}'`);
    let mailed = false;
    for (let i = 0; i < 6 && sql(`select erased_at is not null from pb.cardholder where id = '${gone}'`) !== 't'; i++) { await tick(); mailed ||= sql(`select count(*) from pb.notification_outbox where code = 'account_deletion_done' and to_address = 'gone@example.test'`) === '1'; }
    ok('the job sends the last email, then erases the account', mailed && sql(`select status || ':' || (erased_at is not null) || ':' || (email is null) from pb.cardholder where id = '${gone}'`) === 'closed:true:true', `${mailed} ${sql(`select status from pb.cardholder where id = '${gone}'`)}`);
    ok('the address is nowhere in the database', sql(`select count(*) from pb.notification_outbox where to_address = 'gone@example.test' or html like '%gone@example%'`) === '0' && sql(`select count(*) from pb.audit_log where detail::text like '%gone@example%'`) === '0');
    ok('and the old sign-in is over', (await get('/account')).status === 307);
    jar.set('pb_acct_dev', mine);
    sql(`update app.rate_limit_hits set hits = hits - 1 where key like 'chlogin-ip:%'`);   // this person's sign-in does not use up the sign-ins of the steps below
  }
  // a top-up through the real funding path (test provider): the 4% fee on its own line, the rest on the card
  const benId = sql(`select id from pb.cardholder where email = 'ben@example.test'`);
  sql(`select app.fund_address_put('${benId}', 'usdt-trc20', 'TESTSMOKEADDRESS000000000000000001', 'fake');
       select app.fund_deposit_seen('{"asset": "usdt-trc20", "address": "TESTSMOKEADDRESS000000000000000001", "tx_hash": "smokehash0000001", "amount": "100", "confirmations": 30, "screening": "clear", "live_rate": "1", "provider": "fake"}')`);
  acct = await get('/account');
  ok('a credited top-up shows on the card, after the 4% fee', acct.body.includes('$96.00'), acct.body.match(/money--big[^<]*<\/span>|\$[0-9,.]+/)?.[0] ?? '');
  const topup = await get('/account/topup');
  ok('the top-up page names the one fee and lists the deposit with its fee', topup.status === 200 && topup.body.includes('One fee: 4%') && topup.body.includes('$96.00') && topup.body.includes('(fee $4.00)'), String(topup.status));
  ok('the credit is queued as a branded email and a portal update', sql(`select count(*) from pb.card_mail where code = 'fund_credited'`) === '1' && sql(`select count(*) from pb.holder_notice where code = 'fund_credited'`) === '1');
  await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
  ok('the card email goes out in the brand theme', sql(`select count(*) from pb.notification_outbox where code = 'fund_credited' and to_address = 'ben@example.test' and html like '%/email/logo.png%alt="PiggyBank"%'`) === '1');
  // issuer webhooks: a JIT decision and a clearing, signed like the issuer signs them; a wrong signature is refused
  const benCard = sql(`select issuer_card_id from pb.card c where cardholder_id = '${benId}' and status = 'active' limit 1`);
  const signed = (path, payload, secret = ISSUER_SECRET) => { const body = JSON.stringify(payload), t = Math.floor(Date.now() / 1000);
    return get(path, { method: 'POST', body, headers: { 'content-type': 'application/json', 'x-pb-issuer-signature': `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}` } }); };
  let w = await signed('/api/issuer/authorize', { authId: 'auth_smoke_1', cardId: benCard, amount: 4218, currency: 'USD', merchant: { name: 'SMOKE CAFE', id: 'm_smoke' }, mcc: 5812, channel: 'contactless', country: 'US' });
  ok('the JIT endpoint approves a payment the rules allow', w.status === 200 && JSON.parse(w.body).approve === true, w.body.slice(0, 120));
  w = await signed('/api/issuer/authorize', { authId: 'auth_smoke_2', cardId: benCard, amount: 999999, currency: 'USD', merchant: { name: 'BIG SHOP' }, mcc: 5411, channel: 'pos', country: 'US' });
  ok('and declines one over the limit with the reason code', JSON.parse(w.body).declineCode === 'limit_exceeded', w.body.slice(0, 120));
  ok('a webhook with a wrong signature is refused', (await signed('/api/webhooks/issuer', { eventId: 'evt_bad', type: 'card.shipped', cardId: benCard, at: new Date().toISOString() }, 'x'.repeat(40))).status === 401);
  ok('an unsigned webhook is refused', (await get('/api/webhooks/issuer', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } })).status === 401);
  w = await signed('/api/webhooks/issuer', { eventId: 'evt_smoke_c1', type: 'transaction.cleared', txId: 'tx_smoke_1', authId: 'auth_smoke_1', cardId: benCard, amount: 4218, at: new Date().toISOString() });
  ok('a signed clearing is stored and applied', w.status === 200 && sql(`select status from pb.card_tx where auth_id = 'auth_smoke_1'`) === 'settled');
  ok('the same webhook again changes nothing', (await signed('/api/webhooks/issuer', { eventId: 'evt_smoke_c1', type: 'transaction.cleared', txId: 'tx_smoke_1', authId: 'auth_smoke_1', cardId: benCard, amount: 4218, at: new Date().toISOString() })).status === 200
    && sql(`select count(*) from pb.money_txn where key = 'clear:tx_smoke_1'`) === '1');
  ok('the payment alert went to the bot queue with no card number', sql(`select count(*) from pb.holder_notice where code = 'card_auth_ok'`) === '1' && sql(`select count(*) from pb.tg_message where body ~ '[0-9]([ -]?[0-9]){12,18}'`) === '0');
  // R6: a crypto deposit through the issuer's own deposit webhook (Blowfish funding, the default path), screened first
  const benRef = sql(`select issuer_ref from pb.cardholder where id = '${benId}'`);
  const depAddr = `TEST${createHash('sha256').update(`fake-blowfish:dep:${benRef}:usdt-trc20`).digest('hex').toUpperCase().slice(0, 30)}`;
  // the person's USDT address is now the issuer's own (one address per person and coin)
  sql(`update pb.deposit_address set address = '${depAddr}', provider_ref = 'bfdep_smoke' where cardholder_id = '${benId}' and asset_id = 'usdt-trc20'`);
  const dep = (id, amount, from, screening = 'clear') => signed('/api/webhooks/issuer', { eventId: `evt_dep_${id}`, type: 'deposit.seen', depositId: `dep_${id}`, cardholderId: benRef, asset: 'usdt-trc20', address: depAddr, txHash: `smokedephash${id}`, amount, confirmations: 30, from, screening, at: new Date().toISOString() });
  w = await dep('flag1', '25', 'TESTFLAGMIXER00000000000000000001');
  ok('a deposit from a flagged wallet is held by our second-layer check, with a case', w.status === 200 && sql(`select status from pb.fund_deposit where tx_hash = 'smokedephashflag1'`) === 'held' && sql(`select count(*) from pb.card_case where cardholder_id = '${benId}' and type = 'funds_review'`) === '1');
  w = await dep('ok1', '50', 'TCLEANSENDER000000000000000000001');
  ok('a clean deposit at the issuer address is credited after the fee', sql(`select status || ':' || net_cents from pb.fund_deposit where tx_hash = 'smokedephashok1'`) === 'credited:4800');
  w = await dep('word1', '10', 'TCLEANSENDER000000000000000000001', 'under_watch');
  await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
  ok('a deposit the issuer has a doubt about is held, and stays held at the next look', w.status === 200 && sql(`select status || ':' || issuer_screening from pb.fund_deposit where tx_hash = 'smokedephashword1'`) === 'held:review');
  ok('the sending wallet is kept only as a hash for the self-referral check', sql(`select count(*) from pb.holder_signal where cardholder_id = '${benId}' and kind = 'wallet' and value_hash ~ '^[0-9a-f]{64}$'`) === '2');
  ok('a device signal was recorded at sign-in', sql(`select count(*) from pb.holder_signal where cardholder_id = '${benId}' and kind = 'device'`) === '1');
  // R6: dispute evidence through the upload route (type read from the bytes, private store)
  const txSmoke = sql(`select id from pb.card_tx where auth_id = 'auth_smoke_1'`);
  const dispId = sql(`insert into pb.dispute (cardholder_id, tx_id, reason, amount_cents, deadline_at) values ('${benId}', '${txSmoke}', 'not_received', 4218, now() + interval '100 days') returning id`);
  const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
  const up = (bytes, name, type) => { const fd = new FormData(); fd.set('id', dispId); fd.set('label', 'Receipt'); fd.set('file', new Blob([bytes], { type }), name); return get('/account/evidence', { method: 'POST', body: fd, headers: { origin: BASE } }); };
  let u = await up(png, 'receipt.png', 'image/png');
  ok('an evidence image is stored privately and added to the dispute', u.status === 200 && sql(`select count(*) from pb.dispute_evidence where dispute_id = '${dispId}' and content_type = 'image/png'`) === '1', u.body.slice(0, 120));
  u = await up(Buffer.from('<script>alert(1)</script>'), 'evil.png', 'image/png');
  ok('a file that is not what it says is refused', u.status === 400 && sql(`select count(*) from pb.dispute_evidence where dispute_id = '${dispId}'`) === '1');
  const evId = sql(`select id from pb.dispute_evidence where dispute_id = '${dispId}' limit 1`);
  const evGet = await get(`/account/evidence/${evId}`);
  ok('the owner downloads it with no sniffing and no framing', evGet.status === 200 && evGet.headers.get('x-content-type-options') === 'nosniff' && /attachment/.test(evGet.headers.get('content-disposition') ?? ''));
  // REQ-112: a file has the key its device made. Sent again after a lost answer it is stored once, and only for its owner.
  const once = (path, key, fields, name, bytes, headers) => { const fd = new FormData(); for (const [k, v] of Object.entries(fields)) fd.set(k, v); fd.set('file', new Blob([bytes], { type: 'image/png' }), name); return get(path, { method: 'POST', body: fd, headers: { origin: BASE, 'idempotency-key': key, ...headers } }); };
  const evCount = () => sql(`select count(*) from pb.dispute_evidence where dispute_id = '${dispId}'`), k1 = randomUUID(), k2 = randomUUID();
  const e1 = await once('/account/evidence', k1, { id: dispId, label: 'Chat' }, 'file.png', png), e2 = await once('/account/evidence', k1, { id: dispId, label: 'Chat' }, 'file.png', png);
  ok('evidence sent twice with one key is stored once, with the same answer', e1.status === 200 && e2.body === e1.body && evCount() === '2', `${e1.status} ${e2.status} ${evCount()}`);
  const phone = { authorization: `Bearer ${jar.get('pb_acct_dev')}`, 'x-pb-build': '99', cookie: '' };
  const m1 = await once('/api/m/v1/account/evidence/add', k2, { id: dispId, label: 'From the phone' }, 'x.png', png, phone), m2 = await once('/api/m/v1/account/evidence/add', k2, { id: dispId, label: 'From the phone' }, 'x.png', png, phone);
  ok('the phone sends a file as a form, and twice is once', m1.status === 200 && m2.status === 200 && evCount() === '3', `${m1.status} ${m1.body.slice(0, 120)} ${evCount()}`);
  const stranger = sql(`insert into pb.cardholder (email, is_test, terms_accepted) values ('evidence-other@example.test', true, (select value #>> '{}' from pb.setting where key = 'terms_version')) returning id`), oSid = sql(`insert into pb.cardholder_session (cardholder_id, expires_at) values ('${stranger}', now() + interval '1 day') returning id`);
  const bad = await once('/api/m/v1/account/evidence/add', k2, { id: dispId }, 'x.png', png, { ...phone, authorization: `Bearer ${signSid(COOKIE_SECRET, oSid)}` });
  ok('another person with the same key gets nothing and stores nothing', bad.status === 400 && /not found/.test(bad.body) && evCount() === '3', `${bad.status} ${bad.body.slice(0, 120)}`);
  ok('a form without a signed-in person is turned away', (await once('/api/m/v1/account/evidence/add', randomUUID(), { id: dispId }, 'x.png', png, { ...phone, authorization: '' })).status === 401 && evCount() === '3');
  ok('a cross-site upload is refused', (await get('/account/evidence', { method: 'POST', body: new FormData(), headers: { origin: 'https://evil.example.test' } })).status === 403);
  // R6: the physical card order form: the address is sealed before it reaches the database
  let phys = await get('/account/cards/physical');
  ok('the physical card order form renders', phys.status === 200 && phys.body.includes('Where should we send it?'), String(phys.status));
  await submit('/account/cards/physical', phys.body, (x) => x.includes('name="line1"'), { name: 'Test Person', line1: '1 Example Street', city: 'Exampletown', region: 'ON', postal: 'A1A 1A1', country: 'CA' });
  ok('a physical card is ordered with a sealed address', sql(`select count(*) from pb.card_shipment s join pb.card k on k.id = s.card_id where k.cardholder_id = '${benId}' and s.address_enc like 'v1.%' and s.address_enc not like '%Example%'`) === '1');
  await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
  ok('the issuer got the physical card with the opened address (the card is issued)', sql(`select count(*) from pb.card where cardholder_id = '${benId}' and kind = 'physical' and issuer_card_id is not null`) === '1');
  ok('the order email and the team alert are queued', sql(`select count(*) from pb.card_mail where code = 'physical_order'`) === '1' && sql(`select count(*) from pb.todo where title like 'Physical card to send%'`) === '1');
  // REQ-075 money safety, over the wire: outputs of one transfer, a payment settled in parts, a correction downwards, a body cap
  const benBal = () => Number(sql(`select app._bal('${benId}')`)) + Number(sql(`select app._held('${benId}')`));
  const wire = (p) => signed('/api/webhooks/issuer', { at: new Date().toISOString(), ...p });
  let b0 = benBal();
  for (const outputIndex of [0, 1, 1]) await wire({ eventId: `evt_out_${outputIndex}`, type: 'deposit.seen', depositId: `dep_out_${outputIndex}`, cardholderId: benRef, asset: 'usdt-trc20', address: depAddr, txHash: 'smokebatchhash01', outputIndex, amount: '50', confirmations: 30, screening: 'clear' });
  ok('two outputs of one transfer are two top-ups, a repeat is none', benBal() - b0 === 9600, String(benBal() - b0));
  b0 = benBal();
  await signed('/api/issuer/authorize', { authId: 'auth_smoke_parts', cardId: benCard, amount: 3000, currency: 'USD', merchant: { name: 'SPLIT SHOP', id: 'm_split' }, mcc: 5411, channel: 'online', country: 'US' });
  for (const [i, amount] of [1000, 1500, 700].entries()) await wire({ eventId: `evt_part_${i}`, type: 'transaction.cleared', txId: `tx_part_${i}`, authId: 'auth_smoke_parts', cardId: benCard, amount });
  ok('a payment settled in three parts is charged in full', b0 - benBal() === 3200 && sql(`select app._held('${benId}')`) === '0', String(b0 - benBal()));
  await wire({ eventId: 'evt_adj_1', type: 'balance.adjusted', cardholderId: benRef, amount: -25, reason: 'smoke' });
  ok('a correction downwards is stored and applied', sql(`select processed_at is not null and error is null from pb.issuer_event where event_id = 'evt_adj_1'`) === 't');
  w = await signed('/api/issuer/authorize', { authId: 'auth_smoke_kwd', cardId: benCard, amount: 900, currency: 'KWD', merchant: { name: 'ABROAD' }, mcc: 5411, channel: 'pos', country: 'KW' });
  ok('a payment in another currency with no dollar amount is declined', JSON.parse(w.body).declineCode === 'currency_unsupported', w.body.slice(0, 120));
  ok('a very large body is refused before its signature is read', (await get('/api/issuer/authorize', { method: 'POST', body: 'x'.repeat(70_000) })).status === 413 && (await get('/api/webhooks/funding/btcpay', { method: 'POST', body: 'x'.repeat(70_000) })).status === 413);
  ok('the ledger balances', sql(`select coalesce(sum(cents), 0) from pb.money_entry`) === '0');
  for (const pth of ['/account/cards', '/account/cards/physical', '/account/transactions', '/account/rewards', '/account/tier', '/account/referral', '/account/cases', '/account/security']) {
    const x = await get(pth); ok(`${pth} renders for the cardholder`, x.status === 200 && (x.body.match(/<h1[\s>]/g) ?? []).length === 1, String(x.status));
  }
  const csv = await get(`/account/statement?month=${new Date().toISOString().slice(0, 7)}&format=csv`);
  ok('the statement CSV downloads with its columns and no card number', csv.status === 200 && csv.body.startsWith('"date","posted_date","merchant"') && !/\d{4}[ -]?\d{4}[ -]?\d{4}[ -]?\d{4}/.test(csv.body), String(csv.status));
  ok('no card number is stored or logged', sql(`select count(*) from pb.card where last4 !~ '^[0-9]{4}$'`) === '0' && !/\d{4}[ -]\d{4}[ -]\d{4}[ -]\d{4}/.test(log));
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
  ok('the pay page shows the exact amount, network and address', cg.status === 200 && /25\.00\d{4} USDT/.test(cg.body) && cg.body.includes('TEST-RECEIVING-ADDRESS-000001') && cg.body.includes('Send exactly'), `${cg.status} ${cg.body.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').slice(-600)}`);
  await submit('/account/concierge', cg.body, (x) => x.includes('Send a test payment'), {});
  const tk = () => get('/api/tick', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
  await tk(); await tk();
  ok('below the confirmations setting the order is not paid', sql(`select status from pb.concierge_request where note = 'For two people'`) === 'quoted');
  await tk();
  ok('at the confirmations setting the order turns paid', sql(`select r.status || ':' || p.status || ':' || p.confirmations from pb.concierge_request r join pb.payment p on p.request_id = r.id where r.note = 'For two people'`) === 'paid:confirmed:3');
  ok('the cardholder sees it paid and gets the email', (await get('/account/concierge')).body.includes('Paid. The business has your order.') && sql(`select count(*) from pb.notification_outbox where code = 'concierge_paid'`) === '1');
  {   // a paid order cannot be cancelled: the person reads that, in the browser and in the app
    const late = await submit('/account/concierge', cg.body, (x) => x.includes('>Cancel request<'), {}), id = sql(`select id from pb.concierge_request where note = 'For two people'`);
    const app = await get('/api/m/v1/account/concierge/act', { method: 'POST', body: JSON.stringify({ action: 'cancel', request: id }), headers: { 'content-type': 'application/json', 'x-pb-build': '99', authorization: `Bearer ${amyJar}`, cookie: '' } });
    ok('cancelling an order that is not open says so, on the site and in the app', late.body.includes('That request is not open any more.') && app.status >= 400 && app.body.includes('That request is not open any more.') && sql(`select status from pb.concierge_request where id = '${id}'`) === 'paid', `${late.status} ${app.status} ${app.body.slice(0, 160)}`); }
  {   // what the phone shows outside the app: whose it is comes from the sign-in, and a signed-out phone is forgotten (REQ-120)
    const glance = (path, body, key) => get(`/api/m/v1/${path}`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', 'x-pb-build': '99', cookie: '', ...(key ? { authorization: `Bearer ${key}` } : {}) } });
    const phone = { token: `smoke-phone-${'a'.repeat(30)}`, platform: 'ios', app: '1.1.0', start: 'ab'.repeat(32), draws: true }, kept = () => sql(`select count(*) from app.glance_phone where token = '${phone.token}'`);
    const a = await glance('glance', phone, amyJar), v = JSON.parse(a.body).data?.view;
    ok('the phone gets the words of its widget, with no email or amount in them', a.status === 200 && v?.board?.title === 'My card' && !/@|\$/.test(a.body) && kept() === '1', `${a.status} ${a.body.slice(0, 200)}`);
    ok('no sign-in, or that of a cardholder at the team door, gets no widget', (await glance('glance', phone)).status === 401 && (await glance('staff/glance', { ...phone, token: 'b'.repeat(40) }, amyJar)).status === 401);
    ok('a signed-out phone is forgotten', (await glance('glance', phone, amyJar)).status === 200 && kept() === '1' && (await glance('glance/forget', { token: phone.token })).status === 200 && kept() === '0'); }
  const wd = await get('/widget/alpha-co');
  ok('the widget renders the offers', wd.status === 200 && wd.body.includes('Smoke offer') && !/<script/.test(wd.body));
  ok('the widget may be framed only by the allowed origin', /frame-ancestors https:\/\/alpha\.example\.test$/.test(wd.headers.get('content-security-policy') ?? '') && !wd.headers.get('x-frame-options'), wd.headers.get('content-security-policy') ?? '');
  const other = await get('/fees');
  ok('every other page refuses framing', /frame-ancestors 'none'/.test(other.headers.get('content-security-policy') ?? '') && other.headers.get('x-frame-options') === 'DENY');
  ok('an unknown widget answers 404', (await get('/widget/nope-co')).status === 404);

  // ---------------------------------------------------------------- 4d. account extras: password, change of email, Telegram sign-in
  as(amyJar);
  let set = await get('/account/settings');
  ok('the sign-in settings page opens', set.status === 200 && set.body.includes('id="new-email"') && set.body.includes('Connect Telegram'));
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
  // connect Telegram (with the current password: there is no PIN), then sign in through the bot with the number only this browser shows
  set = await get('/account/settings');
  x = await submit('/account/settings', set.body, (f) => f.includes('id="tg-proof"'), { current: 'not-the-password-1' });
  ok('a sign-in setting does not change without the current password', x.status === 200 && x.body.includes('not your current password') && sql(`select count(*) from pb.cardholder_tg_token where kind = 'link'`) === '0');
  x = await submit('/account/settings', set.body, (f) => f.includes('id="tg-proof"'), { current: PW });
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
  const amyNow = jar.get('pb_acct_dev');
  ok('account messages to the bot make no lead and stay out of the inbox', sql(`select (select count(*) from pb.lead where telegram_user_id = 555010088) + (select count(*) from pb.tg_message where chat_id = 555010088 and direction = 'in')`) === '0');
  // change of email: the card stays on the account
  as(benJar);
  const ben4 = /•••• (\d{4})/.exec((await get('/account')).body)?.[1];
  set = await get('/account/settings');
  await submit('/account/settings', set.body, (f) => f.includes('id="new-email"'), { email: 'ben2@example.test' });
  const mail = sql(`select html from pb.notification_outbox where code = 'cardholder_email_change' and to_address = 'ben2@example.test'`);
  const elink = /href="[^"]*(\/account\/email\?t=[A-Za-z0-9_-]+)"/.exec(mail)?.[1];
  ok('the confirmation goes to the new address and the old one is told', !!elink && sql(`select count(*) from pb.notification_outbox where code = 'cardholder_security_notice' and to_address = 'ben@example.test'`) === '1' && sql(`select count(*) from pb.cardholder where email = 'ben@example.test'`) === '1');
  x = await get(elink ?? '/account/email?t=missing');
  ok('opening the link changes nothing', x.status === 200 && x.body.includes('Use this address') && sql(`select count(*) from pb.cardholder_email_change where used_at is not null`) === '0');
  await submit(elink, x.body, (f) => f.includes('name="t"'), {});
  const stopLink = () => /href="[^"]*(\/account\/email\?stop=[A-Za-z0-9_-]+)"/.exec(sql(`select html from pb.notification_outbox where code = 'cardholder_email_hold' and to_address = 'ben@example.test' order by created_at desc limit 1`))?.[1];
  ok('after the button the change waits, and the old address gets the link that stops it', !!stopLink() && sql(`select count(*) from pb.cardholder where email = 'ben@example.test'`) === '1' && (await get('/account/security')).body.includes('Your email address changes on') && (await get(stopLink())).body.includes('Stop the change'));
  ok('the link works once', ((await get(elink)).headers.get('location') ?? '').includes('email=bad'));
  sql(`update pb.cardholder_email_change set apply_at = now() - interval '1 minute'`);
  await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
  ok('when the wait is over the address changes and every session ends', sql(`select count(*) from pb.cardholder where email = 'ben2@example.test'`) === '1' && sql(`select count(*) from pb.cardholder where email = 'ben@example.test'`) === '0' && ((await get('/account')).headers.get('location') ?? '').includes('/account/sign-in'));
  sql(`update pb.cardholder set money_out_hold_until = null where email = 'ben2@example.test'`); // the day's wait is tested in db/tests/69
  await signInAs('ben2@example.test');
  ok('after the change the same card is on the account', !!ben4 && (await get('/account')).body.includes(`•••• ${ben4}`));

  // the app: a bot check before a sign-in link (docs/changes/0069), used once
  { sql(`delete from app.rate_limit_hits where key like 'chlogin-ip:%'`); // the run asked for its five links of this hour already
    const api = (path, body) => get(`/api/m/v1/${path}`, { ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}), headers: { 'content-type': 'application/json', 'x-pb-build': '99' } });
    const ch = JSON.parse((await api('auth/challenge')).body).data; let n = 0;
    while (createHash('sha256').update(`${ch.nonce}:${n}`).digest().readUIntBE(0, 3) >= 1 << (24 - ch.bits)) n++;
    await new Promise((r) => setTimeout(r, 100)); // the count above kept this process busy: let closed connections be noticed
    const good = { email: 'app@example.test', nonce: ch.nonce, solution: String(n) };
    ok('the app gets a sign-in link after the bot check', ch.bits === 16 && (await api('auth/link', good)).status === 200 && sql(`select count(*) from pb.notification_outbox where to_address = 'app@example.test'`) === '1');
    ok('the same answer does not work twice, a wrong one not at all', (await api('auth/link', good)).status === 400 && (await api('auth/link', { ...good, solution: 'x' })).status === 400);
    sql(`update pb.setting set value = '0' where key = 'signin_links_old_app_per_hour'`);
    const old = await api('auth/link', { email: 'app@example.test' });
    ok('an app without the check is asked to update once the small shared limit is used up', old.status === 426 && JSON.parse(old.body).code === 'update_app', old.body);
    sql(`update pb.setting set value = '60' where key = 'signin_links_old_app_per_hour'`);
    // the two links of an address change, opened in the app: a wait is not told as a change, and the old address stops it
    const link = randomBytes(24).toString('base64url');
    sql(`insert into pb.cardholder_email_change (token_hash, cardholder_id, new_email, expires_at) select '${createHash('sha256').update(link).digest('hex')}', id, 'ben3@example.test', now() + interval '1 hour' from pb.cardholder where email = 'ben2@example.test'`);
    const conf = await api('auth/email', { token: link }), stop = /stop=([A-Za-z0-9_-]+)/.exec(sql(`select html from pb.notification_outbox where code = 'cardholder_email_hold' and to_address = 'ben2@example.test' order by created_at desc limit 1`))?.[1];
    ok('an address change confirmed in the app waits too, and the old address gets its stop link', conf.status === 200 && JSON.parse(conf.body).data.waiting === true && !!stop, conf.body);
    const halt = await api('auth/email', { stop });
    ok('the stop link works in the app, once', halt.status === 200 && (await api('auth/email', { stop })).status === 400 && sql(`select count(*) from pb.cardholder_email_change where new_email = 'ben3@example.test' and cancelled_at is null`) === '0', halt.body);
    sql(`update pb.cardholder set money_out_hold_until = null where email = 'ben2@example.test'`); }

  // ---------------------------------------------------------------- 4e. referral link, promo code, tax, invoice, review, partner page
  const post = (path, body, o = {}) => get(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', origin: BASE, ...(o.headers ?? {}) } });
  x = await get('/r/smoke1');
  ok('a partner link counts the click, remembers the code and lands on the home page', x.status === 302 && x.headers.get('location') === `${BASE}/` && jar.get('pb_ref') === 'smoke1' && sql(`select sum(clicks) from pb.referral_click`) === '1');
  ok('an unknown partner code just lands on the home page', (await get('/r/nobody9')).status === 302 && sql(`select sum(clicks) from pb.referral_click`) === '1');
  await signInAs('ref@example.test');
  jar.delete('pb_ref');
  ok('the new account is tied to the partner', sql(`select p.code from pb.cardholder c join pb.referral_partner p on p.id = c.referral_partner_id where c.email = 'ref@example.test'`) === 'smoke1');
  acct = await get('/account');
  await submit('/account', acct.body, (f) => f.includes('I accept the terms'), {});
  const refJar = jar.get('pb_acct_dev');
  sql(`insert into pb.tax_rule (region, label, rate_pct) values ('ZZ', 'Test tax', 10); update pb.business set tax_region = 'ZZ' where slug = 'alpha-co';
       insert into pb.promo_code (code, pct, max_uses) values ('SMOKE10', 10, 5)`);
  cg = await get('/account/concierge');
  await submit('/account/concierge', cg.body, (f) => f.includes('name="offer"'), { note: 'ref order' });
  cg = await get('/account/concierge');
  x = await submit('/account/concierge', cg.body, (f) => f.includes('name="code"'), { code: 'nope99' });
  ok('an unknown promo code is refused in plain words', x.body.includes('not valid for this offer'));
  await submit('/account/concierge', cg.body, (f) => f.includes('name="code"'), { code: 'smoke10' });
  as(bizJar);
  biz = await get('/account/business');
  ok('the business sees the code before it prices the request', biz.body.includes('Promo code SMOKE10'));
  await submit('/account/business', biz.body, (f) => f.includes('name="amount"') , { amount: '100', route: 'USDT/trc20' });
  ok('price 100, 10 percent off, 10 percent tax: 99 to pay', sql(`select price::numeric(10,2) || ':' || discount::numeric(10,2) || ':' || tax_amount::numeric(10,2) || ':' || amount::numeric(10,2) from pb.concierge_request where note = 'ref order'`) === '100.00:10.00:9.00:99.00');
  as(refJar);
  cg = await get('/account/concierge');
  ok('the cardholder sees the discount, the tax and the exact amount', cg.body.includes('discount SMOKE10') && cg.body.includes('Test tax 10%') && /99\.00\d{4} USDT/.test(cg.body));
  await submit('/account/concierge', cg.body, (f) => f.includes('Send a test payment'), {});
  await tk(); await tk(); await tk();
  const inv = sql(`select i.id || ':' || i.number || ':' || i.total::numeric(10,2) from pb.invoice i join pb.concierge_request r on r.id = i.request_id where r.note = 'ref order'`).split(':');
  ok('paid: one numbered invoice is issued', /^PB-\d{6}$/.test(inv[1] ?? '') && inv[2] === '99.00', inv.join(':'));
  ok('and the partner is owed their rate on the price after the discount, before tax', sql(`select base::numeric(10,2) || ':' || amount::numeric(10,2) || ':' || status from pb.referral_commission`) === '90.00:9.00:owed');
  x = await get(`/account/invoices/${inv[0]}`);
  ok('the cardholder opens their invoice', x.status === 200 && x.body.includes(inv[1]) && x.body.includes('Alpha Co') && x.body.includes('99.00 USDT') && x.body.includes('Test tax'));
  as(amyNow);
  ok('nobody else can open it', (await get(`/account/invoices/${inv[0]}`)).status === 404);
  as(bizJar);
  ok('the business sees the invoice with the buyer masked', (await get('/account/business')).body.includes(inv[1]) && !(await get('/account/business')).body.includes('ref@example.test'));
  x = await get(`/partners/smoke1/${PARTNER_KEY}`);
  ok('the partner page shows counts and what is owed, with no customer detail', x.status === 200 && x.body.includes('Smoke Partner') && x.body.includes('9 USDT') && !x.body.includes('example.test') && /noindex/.test(x.headers.get('x-robots-tag') ?? ''));
  ok('a wrong key is a plain 404', (await get(`/partners/smoke1/${'x'.repeat(32)}`)).status === 404);
  // reviews: real only
  as(refJar);
  cg = await get('/account/concierge');
  ok('a paid order offers the invoice and a review', cg.body.includes('Open the invoice') && cg.body.includes('Write a review'));
  await submit('/account/concierge', cg.body, (f) => f.includes('name="rating"'), { rating: '4', body: 'Smoke review: quick answer and a fair price.' });
  x = await get('/reviews');
  ok('a new review is not public, and the empty page is still offered to search', x.body.includes('No reviews yet') && !/<meta name="robots" content="noindex/.test(x.body) && !x.body.includes('Smoke review') && sql(`select status from pb.review`) === 'pending');
  ok('no review ships with the site', sql(`select count(*) from pb.review`) === '1');
  // ---------------------------------------------------------------- 4f. website chat, AI replies (test model), search, push
  ok('the chat button is on the public pages', (await get('/')).body.includes('Chat with us'));
  x = await post('/api/chat', { body: 'Hello from the smoke run', path: '/fees' });
  let chat = JSON.parse(x.body);
  ok('a chat message is stored and, with AI off, a person is asked', x.status === 200 && chat.messages.length === 2 && chat.messages[1].sender === 'system' && jar.has('pb_chat') && sql(`select count(*) from pb.todo where source = 'chat' and done_at is null`) === '1');
  ok('a chat post from another site is refused', (await post('/api/chat', { body: 'x' }, { headers: { origin: 'https://evil.example.test' } })).status === 403);
  {   // the public routes read 64 KB at most
    const long = 'x'.repeat(70_000), before = sql('select count(*) from pb.chat_message'), views = sql('select count(*) from pb.visitor_signal');
    const c = await post('/api/chat', { body: long }), t = await post('/api/track', { kind: 'page_view', path: '/fees', note: long });
    ok('a message over 64 KB is refused before it is read', c.status === 413 && t.status === 204 && sql('select count(*) from pb.chat_message') === before && sql('select count(*) from pb.visitor_signal') === views, `${c.status} ${t.status}`); }
  const chatJar = jar.get('pb_chat');
  jar.delete('pb_chat');
  ok('another browser reads nothing of it', JSON.parse((await get('/api/chat')).body).messages.length === 0);
  sql(`update pb.setting set value = 'true' where key = 'chat_ai_on'`);
  chat = JSON.parse((await post('/api/chat', { body: 'How do I get a card?' })).body);
  ok('with AI on, the test model answers from the published questions, marked as automatic', chat.messages.length === 2 && chat.messages[1].sender === 'ai' && chat.messages[1].body.includes('Open the Telegram bot') && sql(`select count(*) from pb.todo where source = 'chat' and done_at is null`) === '1');
  chat = JSON.parse((await post('/api/chat', { body: 'I want to talk to a human please' })).body);
  ok('asking for a person hands the chat over', chat.messages.at(-1).sender === 'system' && sql(`select count(*) from pb.todo where source = 'chat' and done_at is null`) === '2');
  jar.delete('pb_chat');
  chat = JSON.parse((await post('/api/chat', { body: 'What will the weather be tomorrow?' })).body);
  ok('a question the facts do not cover goes to a person, never a guess', chat.messages.length === 2 && chat.messages[1].sender === 'system');
  sql(`update pb.setting set value = 'false' where key = 'chat_ai_on'`);
  jar.set('pb_chat', chatJar);
  x = await get('/search?q=fees');
  ok('site search finds a page and a question, and stays out of search engines', x.body.includes('href="/fees"') && x.body.includes('What does it cost?') && /<meta name="robots" content="noindex/.test(x.body));
  ok('site search finds a gated coin page', (await get('/search?q=usdt+trc20')).body.includes('href="/spend/usdt/trc20"'));
  ok('no result says so, and a script in the query is shown as text', (await get('/search?q=zzzzqq')).body.includes('Nothing found') && !(await get('/search?q=%3Cscript%3Ealert(1)%3C/script%3E')).body.includes('<script>alert(1)'));
  ok('searches are counted by their words', sql(`select sum(n) from pb.search_query where q = 'fees'`) === '2');
  sql(`update pb.setting set value = 'true' where key = 'push_on'`);
  await new Promise((r) => setTimeout(r, 100));
  as(amyNow);
  const EP = 'https://fcm.googleapis.com/fcm/send/smoke-amy-device';
  jar.delete('pb_acct_dev');
  ok('push needs a sign-in', (await post('/api/push/subscribe', { endpoint: EP })).status === 401);
  as(amyNow);
  ok('an address that is not a push service is refused', (await post('/api/push/subscribe', { endpoint: 'https://internal.example.test/hook', p256dh: 'k', auth: 'a' })).status === 422);
  x = await post('/api/push/subscribe', { endpoint: EP, p256dh: 'k', auth: 'a' });
  ok('a signed-in cardholder subscribes a browser', x.status === 200 && sql(`select count(*) from pb.push_subscription s join pb.cardholder c on c.id = s.cardholder_id where c.email = 'amy@example.test'`) === '1', x.body);
  ok('the service worker is served', (await get('/sw.js')).body.includes("addEventListener('push'") && ((await get('/sw.js')).headers.get('content-type') ?? '').includes('javascript'));

  // ---------------------------------------------------------------- 5. staff sign-in, inbox reply, roles, suspension
  let page = await get('/sign-in?next=/staff');
  let r = await submit('/sign-in?next=/staff', page.body, (f) => f.includes('name="password"'), { email: 'owner@example.test', password: 'wrong-password-123' });
  ok('a wrong password does not sign in', r.status === 200 && r.body.includes('do not match') && ![...jar.keys()].some((k) => k.startsWith('pb_staff')));
  r = await submit('/sign-in?next=/staff', page.body, (f) => f.includes('name="password"'), { email: 'owner@example.test', password: PASSWORD });
  ok('the right password moves on to the second step', r.status === 303 && (r.headers.get('location') ?? '').includes('/sign-in/second-factor'), `${r.status} ${r.headers.get('location')}`);
  ok('a password alone does not open the portal', (await get('/staff')).status === 307);
  const AWAY = encodeURIComponent('/staff/..//elsewhere.example.test/x');
  { const o = await get(`/sign-in?next=${AWAY}`), f = await get(`/sign-in/second-factor?next=${AWAY}`);
    ok('the sign-in pages keep the person on this site', o.status === 307 && !decodeURIComponent(o.headers.get('location') ?? '').includes('elsewhere') && f.status === 200 && !/name="next" value="[^"]*elsewhere/.test(f.body), o.headers.get('location') ?? ''); }
  page = await get('/sign-in/second-factor?next=/staff');
  const enrol = await submit('/sign-in/second-factor?next=/staff', page.body, () => true, {});
  const secret = /<p class="mono">([A-Z2-7 ]{20,})<\/p>/.exec(enrol.body)?.[1]?.replace(/ /g, '');
  ok('enrolment shows the authenticator key', !!secret);
  await submit('/sign-in/second-factor?next=/staff', enrol.body, (f) => f.includes('name="code"'), { code: '000000' });
  ok('a wrong code does not open the portal', (await get('/staff')).status === 307 && sql(`select count(*) from pb.audit_log where action = 'second_factor_failed'`) === '1');
  r = await submit('/sign-in/second-factor?next=/staff', enrol.body, (f) => f.includes('name="code"'), { code: codeAt(secret) });
  ok('the right code shows ten recovery codes once', (r.body.match(/<li>[a-z0-9]{5}-[a-z0-9]{5}<\/li>/g) ?? []).length === 10, String(r.status));
  { const o = await get(`/sign-in?next=${AWAY}`); ok('and so does the step after sign-in', o.status === 307 && (o.headers.get('location') ?? '').endsWith('/staff'), o.headers.get('location') ?? ''); }
  // the academy is closed until the staff agreement is signed: the page sends the person to sign first
  r = await get('/staff/academy');
  ok('the academy waits for the staff agreement', r.status === 307 && (r.headers.get('location') ?? '').includes('/staff/agreement'), String(r.status));
  page = await get('/staff/agreement');
  ok('the agreement page shows the clauses', page.status === 200 && page.body.includes('Keep PiggyBank information private') && page.body.includes('No competing work'), String(page.status));
  sql(`insert into pb.staff_agreement (staff_id, version, engagement, typed_name) select id, app._setting_text('staff_agreement_version'), engagement, name from pb.staff on conflict do nothing`);
  const PORTAL = ['/staff', '/staff/cases', '/staff/disputes', '/admin/cards', '/admin/cards?view=approvals', '/admin/cards?view=referrals', '/admin/cards?view=redemptions', '/admin/cards?view=rules', '/admin/cards?view=leaderboard', '/admin/cards?view=broadcasts', '/admin/cards?view=shipments', '/admin/cards/simulator', '/admin/social', '/admin/social?view=plan', '/admin/social?view=new', '/admin/social?view=channels', '/admin/social?view=report', '/admin/social?view=paid', '/staff/social', '/staff/social?view=plan', '/staff/shipments', '/admin/status', '/admin/alerts', '/admin/alerts?role=admin', '/admin/transparency', '/staff/notifications', '/admin/accounting', '/admin/accounting?view=journal', '/admin/agreements', '/staff/leads', '/staff/inbox', '/staff/inbox?show=all&open=telegram:555010077', '/staff/visitors', '/staff/cardholders', '/staff/townhall', '/admin/replies', '/admin/documents', '/admin/telegram', '/staff/passkeys', '/staff/reviews', '/staff/search', '/staff/search?q=amy', '/staff/todos', '/staff/agents', '/admin/agents', '/staff/alerts', '/staff/activity',
    '/admin', '/admin/settings', '/admin/seo', '/admin/emails', '/admin/concierge', '/admin/money', '/admin/referrals', '/admin/referrals?view=payouts', '/admin/campaigns', '/admin/books', '/admin/books?view=repeating', '/admin/books?view=invoices', '/admin/books?view=payments', '/admin/books?view=rates', '/admin/books?view=reconcile', '/admin/profit', '/admin/licensing', '/admin/licensing?view=invoices', '/admin/licensing?view=risk', ...['week', 'links', 'campaigns', 'profile', 'chatgpt', 'ai', 'community', 'channels', 'search'].map((v) => `/staff/growth?view=${v}`), '/admin/usage', '/admin/careers', '/admin/games', '/admin/health', '/admin/self-healing', '/admin/audit', '/admin/staff', '/staff/guide', '/staff/academy', '/admin/academy', '/admin/deck'];
  for (const p of PORTAL) { const x = await get(p); ok(`super admin opens ${p}`, x.status === 200 && /<h1/.test(x.body) && /noindex/.test(x.headers.get('x-robots-tag') ?? ''), String(x.status)); }
  // REQ-083: a month of the balance statement with its document, and who hears about what
  // the Admin pages of the phone app that the server answers itself, asked with the same session the app holds
  for (const path of ['admin/accounting', 'admin/academy', 'admin/deck', 'admin/emails', 'admin/cards/simulator', 'admin/investors', 'staff/learn/home', 'staff/learn/guides', 'staff/learn/gate']) {
    const r = await fetch(`${BASE}/api/m/v1/${path}`, { method: path.startsWith('admin') ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-pb-build': '99', authorization: `Bearer ${jar.get('pb_staff_dev')}` }, ...(path.startsWith('admin') ? { body: '{}' } : {}) }), t = await r.text();
    ok(`the app opens ${path}`, r.status === 200 && JSON.parse(t).ok === true, t.slice(0, 160));
  }
  {
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n'), month = sql(`select to_char(now() - interval '1 month', 'YYYY-MM')`);
    const save = (bytes, over = {}) => { const fd = new FormData(); for (const [k, v] of Object.entries({ month, balances_usd: '1250.00', points_usd: '40.50', held_usd: '1300.00', attested_by: 'Smoke finance', note: '', ...over })) fd.set(k, v); if (bytes) fd.set('file', new Blob([bytes], { type: 'application/pdf' }), 'statement.pdf'); return get('/admin/transparency/save', { method: 'POST', body: fd, headers: { origin: BASE } }); };
    ok('the transparency page says plainly that no statement exists', (await get('/transparency')).body.includes('None has been published yet'));
    ok('a file that is not a PDF is refused', (await save(Buffer.from('hello'))).status === 400);
    ok('a month that has not ended is refused', (await save(pdf, { month: sql(`select to_char(now(), 'YYYY-MM')`) })).status === 400);
    const sv = await save(pdf); ok('a month is published with its document', sv.status === 200, sv.body);
    const tp = await get('/transparency'), dl = await fetch(`${BASE}/transparency/statement/${month}`);
    ok('the public page shows the amounts, the fingerprint and the document', tp.body.includes('$1,250.00') && tp.body.includes(sql(`select file_sha256 from pb.attestation`)) && dl.status === 200 && Buffer.from(await dl.arrayBuffer()).equals(pdf));
    ok('a stranger cannot publish', (await fetch(`${BASE}/admin/transparency/save`, { method: 'POST', body: new FormData(), headers: { origin: BASE }, redirect: 'manual' })).status !== 200);
    const al = await get('/admin/alerts?role=support');
    await submit('/admin/alerts?role=support', al.body, (x) => x.includes('value="staff_alert_set"') && x.includes('value="cases"'), { 'b:email': 'true', quiet_from: '22', quiet_to: '7' });
    ok('an alert rule of a role is saved with its quiet hours', sql(`select enabled || ':' || quiet_from || ':' || quiet_to from pb.staff_alert_rule where event = 'cases' and role = 'support' and channel = 'email'`) === 'true:22:7');
  }
  { const w = await widgetsFit(); ok("What's new and Report a bug fit a 360 px phone for the super admin (kit portal-widgets-width)", w.code === 0, w.o.slice(0, 2500)); }
  // the role agents (migration 0066): the runner's address, the Admin's switch and the refusal in words
  {
    const agent = (key, body) => get('/api/agent', { method: 'POST', headers: { cookie: '', 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(body) });
    const key = `agk_${randomBytes(32).toString('hex')}`;
    ok('the agents address refuses a call without a key and one with a key nobody made', (await agent(null, { op: 'alive' })).status === 401 && (await agent(key, { op: 'alive' })).status === 401);
    sql(`select app._agent_setup_make(jsonb_build_object('support', encode(public.digest('${key}', 'sha256'), 'hex')))`);
    const alive = JSON.parse((await agent(key, { op: 'alive' })).body);
    ok('an agent with its key is known, and off', alive.ok === true && alive.role === 'support' && alive.enabled === false && alive.tools >= 10, JSON.stringify(alive));
    ok('an agent that is off gets no work', (await agent(key, { op: 'next' })).status === 403);
    let ag = await get('/admin/agents');
    ok('the Admin sees every agent and a switch', ['support', 'admin', 'super_admin'].every((r) => ag.body.includes(`data-testid="agent-${r}"`)) && ag.body.includes('value="switch"'));
    let sw = await submit('/admin/agents', ag.body, (f) => f.includes('value="switch"') && f.includes('value="support"'), {});
    ag = await get(sw.headers.get('location') ?? '/admin/agents');
    ok('an agent that has not passed its academy cannot be switched on, and the page says why', ag.body.includes('has not passed its academy') && sql(`select enabled from app.agent_role where role = 'support'`) === 'f', ag.body.slice(0, 200));
    sql(`insert into app.academy_attempt (staff_id, section_id, correct, total, score_bps, passed) select distinct r.staff_id, ps.section_id, 5, 5, 10000, true from app.agent_role r join app.academy_path p on r.role = any (p.roles) join app.academy_path_section ps on ps.path_code = p.code where r.role = 'support'`);
    await submit('/admin/agents', ag.body, (f) => f.includes('value="switch"') && f.includes('value="support"'), {});
    ok('after its academy the switch works', sql(`select enabled from app.agent_role where role = 'support'`) === 't');
    // a cardholder's question answered by the agent: the site emails it, as after a person's reply
    sql(`insert into pb.cardholder (id, email) values ('65000000-0000-4000-8000-000000000001', 'agent-holder@example.test'); insert into pb.support_message (cardholder_id, direction, body, at) values ('65000000-0000-4000-8000-000000000001', 'in', 'How do I order a physical card?', now() - interval '20 minutes')`);
    ok('a wait of a test address is found by its list', sql(`select count(*) from app._agent_work('support') where ref like 'support:65000000%'`) === '1');
    await agent(key, { op: 'sweep' });
    sql(`update app.agent_item set priority = 1 where source_ref like 'support:65000000%'; update app.agent_item set priority = 5 where source_ref not like 'support:65000000%'`);
    const item = JSON.parse((await agent(key, { op: 'next' })).body).item;
    const tool = async (name, args, confirm) => JSON.parse((await agent(key, { op: 'call', args: { id: item?.id, tool: name, args, ...(confirm ? { confirm: true } : {}) } })).body);
    const holder = { id: '65000000-0000-4000-8000-000000000001' }, say = { ...holder, body: 'Open Cards and press Order a physical card.' };
    await tool('cardholder_messages', holder);
    ok('a preview sends no email', (await tool('reply_cardholder', say)).preview === true && sql(`select count(*) from pb.notification_outbox where to_address = 'agent-holder@example.test'`) === '0');
    const sent = await tool('reply_cardholder', say, true);
    ok('the confirmed answer is saved and emailed once', !!sent.result && sql(`select count(*) from pb.support_message where cardholder_id = '${holder.id}' and direction = 'out'`) === '1' && sql(`select count(*) from pb.notification_outbox where to_address = 'agent-holder@example.test' and code = 'cardholder_support_reply'`) === '1', JSON.stringify(sent));
    ok('and the agent is finished with it', (await agent(key, { op: 'finish', args: { id: item?.id, result: 'done', summary: 'Answered.' } })).status === 200 && sql(`select status from app.agent_item where id = '${item?.id}'`) === 'done');
    ag = await get('/staff/agents');
    const ask = await submit('/staff/agents', ag.body, (f) => f.includes('value="ask"'), { role: 'support', title: 'Look at the oldest lead' });
    ok('a person asks the agent from the staff portal', (ask.headers.get('location') ?? '').includes('ok=1') && sql(`select count(*) from app.agent_item where source = 'staff' and title = 'Look at the oldest lead'`) === '1', String(ask.headers.get('location')));
    sql(`update app.agent_role set enabled = false; delete from pb.support_message where cardholder_id = '${holder.id}'; delete from pb.notification_outbox where to_address = 'agent-holder@example.test'`);
  }
  // site errors (migration 0042): a crash beacon is kept with no address or number in it, a path that is not a site path is dropped
  const beacon = (b) => fetch(`${BASE}/api/track`, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': UA }, body: JSON.stringify(b) });
  await beacon({ kind: 'client_error', path: '/fees', message: 'TypeError: x is undefined for kim@example.test +1 555 0100 12', filename: `${BASE}/_next/static/a.js`, stack: `TypeError: x\n    at f (${BASE}/_next/static/a.js:1:2)` });
  await beacon({ kind: 'client_error', path: 'https://x.example.test/y', message: 'TypeError: y is undefined' });
  ok('a browser crash is kept with the address and number masked', sql(`select count(*) from pb.site_error where path = '/fees' and kind = 'crash' and message like '%[email]%' and message like '%[number]%' and message not like '%example.test%' and message like '% at %'`) === '1');
  ok('a crash from a path that is not a site path is dropped', sql(`select count(*) from pb.site_error where path like 'http%'`) === '0');
  // our Android app reports its errors with its web library's name, which the bot list holds; any other call of that library is dropped
  const appBeacon = (b) => fetch(`${BASE}/api/track`, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'okhttp/4.12.0' }, body: JSON.stringify(b) });
  await appBeacon({ kind: 'client_error', path: '/app/fees', message: 'App 1.0.0 android: TypeError: z is not a function' });
  await appBeacon({ kind: 'client_error', path: '/app/other', message: 'TypeError: z is not a function' });
  ok('an error of the phone app is kept, the same library without the app is dropped', sql(`select string_agg(path, ',') from pb.site_error where path like '/app/%'`) === '/app/fees');
  // R6 social: generate, approve the exact text, publish through the channel adapters (test accounts), pull results
  const ownerId = sql(`select id from pb.staff where email = 'owner@example.test'`);
  // next month: its first day is at most 31 days away, inside the queue's 45-day window on any day (two months out fell outside it from Dec 1)
  // from the 20th the social job may already have made next month's plan: make it only when it has not
  const planM = sql(`select (date_trunc('month', now()) + interval '1 month')::date`);
  sql(`select app._social_plan_make('${planM}', '${ownerId}') where not exists (select 1 from app.social_plan_post s where s.month = '${planM}')`);
  // REQ-008: the kit's monthly plan; approving it moves each post to the approval queue for its exact text
  const plan = await get(`/admin/social?view=plan&month=${planM}`);
  ok('the monthly plan lists next month\'s posts', plan.status === 200 && plan.body.includes('data-testid="social-posts"'));
  if (sql(`select count(*) from app.social_plan_post where month = '${planM}' and status = 'draft'`) !== '0') await submit(`/admin/social?view=plan&month=${planM}`, plan.body, (x) => x.includes('value="social_plan_decide"') && x.includes('value="approve_all"'), {});
  ok('approved plan posts wait in the approval queue', sql(`select count(*) from app.social_plan_post s join pb.social_variant v on v.id = s.variant_id where s.month = '${planM}' and s.status = 'approved' and v.status = 'review'`) !== '0');
  let soc = await get('/admin/social');
  ok('the approval queue shows the week with a tick box per post', soc.status === 200 && soc.body.includes('data-guide="social-week"') && soc.body.includes('name="row"'));
  const vX = sql(`select v.id from pb.social_variant v join pb.social_post p on p.id = v.post_id join app.social_plan_post s on s.variant_id = v.id where v.channel_id = 'x' and p.format = 'text' and not v.second_needed and v.lint -> 'errors' = '[]'::jsonb and v.status = 'review' order by v.scheduled_at limit 1`);
  soc = await get(`/admin/social?view=queue&id=${vX}`);
  const canApprove = soc.body;
  ok('one post shows the channel preview with its count and disclaimers', soc.body.includes('characters') && soc.body.includes('Approve this text'));
  await submit(`/admin/social?view=queue&id=${vX}`, soc.body, (x) => x.includes('value="social_decide"') && x.includes('value="approve"'), {});
  ok('approving records the text hash', sql(`select count(*) from pb.social_approval a join pb.social_variant v on v.id = a.variant_id where v.id = '${vX}' and a.text_hash = v.text_hash`) === '1');
  sql(`update pb.social_variant set scheduled_at = now() - interval '1 minute' where id = '${vX}'`);
  sql(`update pb.social_post set scheduled_at = now() - interval '1 minute' where id = (select post_id from pb.social_variant where id = '${vX}')`);
  sql(`update pb.social_variant set status = 'approved' where id = '${vX}'`);
  await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
  ok('the approved post is published to the test account once', sql(`select status || ':' || (platform_post_id is not null) from pb.social_variant where id = '${vX}'`) === 'published:true');
  ok('its results are pulled back', sql(`select count(*) from pb.social_metric where variant_id = '${vX}' and impressions > 0`) === '1');
  ok('nothing unapproved was published', sql(`select count(*) from pb.social_variant v where v.status = 'published' and not app._social_approved(v)`) === '0');
  ok('the published post is posted in the plan', sql(`select status from app.social_plan_post where variant_id = '${vX}'`) === 'posted');

  // R7 social media: a post with its file missing stays blocked; the file is checked from its bytes, stored privately and
  // handed to the platform through a short-lived signed link; sign-ups are counted on the post that brought them
  const pngBytes = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
  const mpost = JSON.parse(sql(`select app._adm_social_post_new('${ownerId}', jsonb_build_object('pillar', 'product', 'format', 'image', 'title', 'Smoke image post', 'caption', 'No number on the card. The details live behind your PIN.', 'channels', '["x"]'::jsonb, 'at', (now() + interval '3 days')::text, 'link', 'https://piggybank.cards/how-it-works'))`));
  const mv = sql(`select id from pb.social_variant where post_id = '${mpost.post}'`);
  soc = await get(`/admin/social?view=queue&id=${mv}`);
  ok('a post with its file missing says so and offers the upload', soc.body.includes('No file yet') && soc.body.includes('Add the image before approving') && soc.body.includes('data-testid="social-file-input"'));
  ok('the post link carries the tag of its post', sql(`select final_text like '%utm_source=x&utm_medium=social&utm_campaign=%&utm_content=' || left(id::text, 8) || '%' from pb.social_variant where id = '${mv}'`) === 't');
  const mup = (bytes, name, type) => { const fd = new FormData(); fd.set('id', mpost.post); fd.set('file', new Blob([bytes], { type }), name); return get('/staff/social/media', { method: 'POST', body: fd, headers: { origin: BASE } }); };
  let ur = await mup(Buffer.from('<?php echo 1; ?> not an image'), 'evil.png', 'image/png');
  ok('a file that is not an image is refused whatever its name says', ur.status === 400 && /JPEG or PNG image, or an MP4/.test(ur.body), ur.body.slice(0, 120));
  ur = await mup(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(9 * 1048576)]), 'big.png', 'image/png');
  ok('an image over the size cap is refused', ur.status === 400 && /larger than 8 MB/.test(ur.body), ur.body.slice(0, 120));
  ok('nothing was stored or attached by the refusals', sql(`select count(*) from pb.social_post where id = '${mpost.post}' and media_key is not null`) === '0');
  const aprv = await get(`/admin/social?view=queue&id=${mv}`);
  ok('a post with no file says why it cannot be approved, in place of the button', aprv.body.includes('It can be approved once the notes in red are solved.') && !aprv.body.includes('Approve this text'));
  // the button of another post, sent with this post's id: the server refuses it too
  await submit(`/admin/social?view=queue&id=${mv}`, canApprove, (x) => x.includes('value="social_decide"') && x.includes('value="approve"'), { id: mv, hash: sql(`select text_hash from pb.social_variant where id = '${mv}'`) });
  ok('a post with no file cannot be approved', sql(`select count(*) from pb.social_approval where variant_id = '${mv}'`) === '0');
  ur = await mup(pngBytes, 'card.png', 'image/png');
  ok('a real image is accepted', ur.status === 200 && /Image added/.test(ur.body), ur.body.slice(0, 120));
  const mkey = sql(`select media_key from pb.social_post where id = '${mpost.post}'`);
  ok('it sits under a key the server built, with its type and size recorded', /^social\/[0-9]{4}\/[0-9]{2}\/[0-9a-f-]{36}\.png$/.test(mkey) && sql(`select media_type || ':' || media_bytes from pb.social_post where id = '${mpost.post}'`) === `image:${pngBytes.length}`);
  const prev = await get(`/staff/social/media/${mpost.post}`);
  ok('the team can open it, and only the team', prev.status === 200 && /image\/png/.test(prev.headers.get('content-type') ?? '') && (await fetch(`${BASE}/staff/social/media/${mpost.post}`, { redirect: 'manual' })).status !== 200);
  { // more files of one post, from the phone app
    const onApp = async (path, body) => { const r = await get(`/api/m/v1/staff/${path}`, { method: 'POST', body: JSON.stringify(body), headers: { origin: BASE, cookie: '', 'content-type': 'application/json', 'x-pb-build': '99', 'idempotency-key': randomUUID(), authorization: `Bearer ${jar.get('pb_staff_dev')}` } }); let d = {}; try { d = JSON.parse(r.body); } catch {} return { status: r.status, ...d }; };
    const files = () => sql(`select count(*) from pb.social_media where post_id = '${mpost.post}'`);
    const add = await onApp('social/media', { id: mpost.post, more: '1', base64: pngBytes.toString('base64') });
    ok('the app adds one more file to a post and the first one stays', add.ok && files() === '1' && sql(`select media_key from pb.social_post where id = '${mpost.post}'`) === mkey, JSON.stringify(add).slice(0, 200));
    const mid = sql(`select id from pb.social_media where post_id = '${mpost.post}'`), seen = await onApp('file', { kind: 'more', id: mid });
    ok('the app opens that file', seen.ok && Buffer.from(seen.data.base64, 'base64').equals(pngBytes), JSON.stringify(seen).slice(0, 120));
    const drop = await onApp('social/media', { id: mid, more: '1', remove: true });
    ok('and takes it off again, the first one stays', drop.ok && files() === '0' && sql(`select media_key from pb.social_post where id = '${mpost.post}'`) === mkey, JSON.stringify(drop).slice(0, 200));
  }
  soc = await get(`/admin/social?view=queue&id=${mv}`);
  ok('the queue shows the file and no longer blocks', soc.body.includes(`/staff/social/media/${mpost.post}`) && !soc.body.includes('Add the image before approving'));
  await submit(`/admin/social?view=queue&id=${mv}`, soc.body, (x) => x.includes('value="social_decide"') && x.includes('value="approve"'), {});
  ok('with the file the post is approved', sql(`select count(*) from pb.social_approval where variant_id = '${mv}' and decision = 'approve'`) === '1');
  const SECRET = `${COOKIE_SECRET}:social-media`, now = Date.now();
  const link = await fetch(`${BASE}/api/social-media/${signMediaToken(SECRET, mkey, 600, now)}`, { headers: { 'user-agent': 'facebookexternalhit/1.1' } });
  ok('a platform fetches the file through a signed link without signing in', link.status === 200 && /image\/png/.test(link.headers.get('content-type') ?? '') && Buffer.from(await link.arrayBuffer()).equals(pngBytes));
  ok('a link that is expired, tampered with or signed with another secret is a plain 404',
    (await fetch(`${BASE}/api/social-media/${signMediaToken(SECRET, mkey, 60, now - 7200_000)}`)).status === 404
    && (await fetch(`${BASE}/api/social-media/${signMediaToken(SECRET, mkey, 600, now).replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'))}`)).status === 404
    && (await fetch(`${BASE}/api/social-media/${signMediaToken('x'.repeat(40), mkey, 600, now)}`)).status === 404);
  ok('a range of the file can be asked for', (await fetch(`${BASE}/api/social-media/${signMediaToken(SECRET, mkey, 600, now)}`, { headers: { range: 'bytes=0-7' } })).status === 206);
  sql(`update pb.social_variant set scheduled_at = now() - interval '1 minute' where id = '${mv}'; update pb.social_post set scheduled_at = now() - interval '1 minute' where id = '${mpost.post}'`);
  sql(`update pb.social_variant set status = 'approved' where id = '${mv}'`);
  await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
  ok('the post with its file is published to the test account', sql(`select status from pb.social_variant where id = '${mv}'`) === 'published');
  const vpost = JSON.parse(sql(`select app._adm_social_post_new('${ownerId}', jsonb_build_object('pillar', 'culture', 'format', 'video', 'title', 'Smoke video post', 'caption', 'When the coffee is paid before you finish ordering.', 'channels', '["instagram"]'::jsonb, 'at', (now() + interval '3 days')::text))`));
  ok('a video post with no video stays blocked with a message', sql(`select lint -> 'errors' -> 0 ->> 'msg' from pb.social_variant where post_id = '${vpost.post}'`) === 'Add the video before approving. The post does not go out without its file.');
  // sign-ups matched to the post: the first tagged visit moves from the visitor to the lead and the cardholder
  sql(`insert into pb.visitor (id, utm) values ('vis_smoke_social1', jsonb_build_object('utm_source', 'x', 'utm_medium', 'social', 'utm_content', left('${mv}', 8)));
       insert into pb.lead (telegram_user_id, source, form, visitor) values (555019911, 'telegram', 'bot', 'vis_smoke_social1');
       select app.bot_start(555019911, 'smokefan', 'Fan', null)`);
  ok('the sign-up is tied to the post', sql(`select signup_post from pb.cardholder where telegram_user_id = 555019911`) === mv.slice(0, 8));
  soc = await get('/admin/social?view=report');
  ok('the results list the sign-ups of each post', soc.body.includes('Sign-ups per post') && soc.body.includes('Smoke image post'));
  // the engagement inbox: basic questions get a labelled AI reply, everything else waits with the time to reply
  await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
  ok('comments and DMs from the four test channels are in one inbox', sql(`select count(*) from pb.social_inbox`) === '16');
  ok('the basic questions were answered by a labelled AI reply and sent', sql(`select count(*) from pb.social_inbox where reply_auto and status = 'replied' and reply_text like 'AI reply from PiggyBank: %'`) === '8');
  ok('the balance questions and plain comments wait for a person, never for the AI', sql(`select count(*) from pb.social_inbox where status = 'open' and route = 'staff' and not reply_auto and due_at is not null`) === '8' && sql(`select count(*) from pb.social_inbox where reply_auto and body ~* 'balance|account'`) === '0');
  soc = await get('/staff/inbox?channel=social');
  ok('the one inbox shows the social messages that wait, never the ones the AI answered', soc.status === 200 && soc.body.includes('Why is my balance wrong?') && !soc.body.includes('How much does the card cost?'));
  soc = await get('/admin/social?view=answers');
  ok('and the AI answers, labelled', soc.body.includes('AI reply from PiggyBank:') && soc.body.includes('How much does the card cost?'));
  ok('the old social inbox address leads to the one inbox', ((await get('/admin/social?view=inbox')).headers.get('location') ?? '').match(/^\S*\/staff\/inbox\?.*channel=social/) !== null);
  const sm = `/staff/inbox?channel=social&open=social:${sql(`select id from pb.social_inbox where status = 'open' and route = 'staff' limit 1`)}`;
  soc = await get(sm);
  await submit(sm, soc.body, (x) => x.includes('value="social_inbox_reply"'), { body: 'Sorry about that. Message the bot with /support and a person will look at your account.' });
  await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
  ok('a staff reply is sent under the person, not the AI', sql(`select count(*) from pb.social_inbox where status = 'replied' and not reply_auto and reply_by is not null and reply_text like 'Sorry about that%'`) === '1');
  const lead = sql(`select id from pb.lead where telegram_user_id = 555010077`);
  ok('the lead page shows what the visitor did', (await get(`/staff/leads/${lead}`)).body.includes('Clicked Open the bot'));
  const TG = '/staff/inbox?show=all&open=telegram:555010077';
  ok('the old inbox, chat and unanswered addresses lead to the one inbox', (await Promise.all(['/staff/inbox/555010077', '/staff/chat', '/staff/unanswered'].map(get))).every((q) => q.status >= 300 && q.status < 400 && (q.headers.get('location') ?? '').includes('/staff/inbox')));
  page = await get(TG);
  ok('the inbox shows the message', page.body.includes('How do I top up?'));
  r = await submit(TG, page.body, (f) => f.includes('value="inbox_reply"'), { body: 'Open the bot menu and choose Top up.' });
  ok('a staff reply reaches the bot chat', sql(`select send_status || ':' || (staff_id is not null) from pb.tg_message where chat_id = 555010077 and body like 'Open the bot menu%'`) === 'sent:true', r.status + ' ' + r.body.slice(0, 200));
  ok('the reply closed the to-do and set the lead to contacted', sql(`select (select count(*) from pb.todo where dedupe = 'tg:555010077' and done_at is null) || ':' || (select status from pb.lead where id = '${lead}')`) === '0:contacted');
  ok('a door write is in the audit log and the chain verifies', sql(`select (count(*) > 0) and app.audit_chain_ok() from pb.audit_log where action = 'staff_do' and target_id = 'inbox_reply'`) === 't');
  const amyId = sql(`select id from pb.cardholder where email = 'amy@example.test'`);
  page = await get(`/staff/inbox?show=all&open=support:${amyId}`);
  ok('staff see the support message and no card data', page.body.includes('Smoke: my top-up has not arrived.') && !/•••• •••• ••••/.test(page.body));
  await submit(`/staff/inbox?show=all&open=support:${amyId}`, page.body, (f) => f.includes('value="cardholder_reply"'), { body: 'It has arrived now.' });
  ok('a staff reply is saved and emailed in the brand theme', sql(`select count(*) from pb.notification_outbox where code = 'cardholder_support_reply' and to_address = 'amy@example.test' and html like '%/email/logo.png%alt="PiggyBank"%'`) === '1');
  // R3 in the portal: push after a staff reply, chat reply, review moderation, staff search, campaign, promo code, partner
  await tk();
  ok('the staff reply woke the cardholder device with a push that carries no text', sql(`select n.status || ':' || n.topic from pb.push_notice n join pb.push_subscription s on s.id = n.subscription_id where s.endpoint = '${EP}'`) === 'sent:support');
  x = await post('/api/push/pull', { endpoint: EP });
  ok('the service worker pulls the text once, with its endpoint as the key', JSON.parse(x.body).notices[0]?.title === 'PiggyBank support replied' && JSON.parse((await post('/api/push/pull', { endpoint: EP })).body).notices.length === 0);
  const chatId = sql(`select c.id from pb.chat c join pb.chat_message m on m.chat_id = c.id where m.body = 'Hello from the smoke run'`);
  ok('staff search finds a cardholder by email', (await get('/staff/search?q=amy%40example')).body.includes(`/staff/cardholders/${amyId}`));
  page = await get(`/staff/inbox?show=all&open=chat:${chatId}`);
  { const m = await get('/api/staff/live-map'), j = JSON.parse(m.body), pin = j.pins?.find((x) => x.city === 'Montréal');
    ok('the live map shows the visit where the network says, with its page', m.status === 200 && pin?.lat === 45.5 && pin.lng === -73.6 && pin.path === '/faq', m.body.slice(0, 400));
    ok('the live map holds no name or email', !/example\.test/.test(m.body)); ok('Visitors opens on the map', (await get('/staff/visitors')).body.includes('Live map'));
    const out = await fetch(`${BASE}/api/staff/live-map`); ok('the live map answers the team only', out.status === 401); ok('the map files are served', (await fetch(`${BASE}/live-map/world.geojson`)).status === 200); }
  // REQ-112: the map's small answer, and a bug report with its pictures sent ahead, from the website and from the phone app
  { const team = { authorization: `Bearer ${jar.get('pb_staff_dev')}`, 'x-pb-build': '99', cookie: '' }, onApp = async (path, body, headers = team) => { const r = await get(`/api/m/v1/staff/${path}`, { ...(body ? { method: 'POST', body: body instanceof FormData ? body : JSON.stringify(body) } : {}), headers: { origin: BASE, ...(body && !(body instanceof FormData) ? { 'content-type': 'application/json' } : {}), ...headers } }); return { status: r.status, ...(() => { try { return JSON.parse(r.body); } catch { return {}; } })() }; };
    await reading('beat');   // the visitor still reads: "now" means the last two minutes, and the run got here later than that
    const small = JSON.parse((await get('/api/staff/live-map?now=1')).body), same = await onApp('read', { tier: 'staff', name: 'live_map', p: { part: 'now' } }), whole = JSON.parse((await get('/api/staff/live-map')).body);
    ok('the live map answers who is here now, small, on the website and in the app', small.now?.some((x) => x.city === 'Montréal' && whole.pins.some((q) => q.id === x.id)) && !small.pins && same.ok && same.data.now?.length === small.now.length, JSON.stringify({ small, same }).slice(0, 500));
    ok('the app asks the live map with a session of the team only', (await onApp('read', { tier: 'staff', name: 'live_map', p: { part: 'now' } }, { ...team, authorization: '' })).status === 401 && (await onApp('read', { tier: 'staff', name: 'live_map', p: { part: 'now' } }, { ...team, authorization: `Bearer ${jar.get('pb_acct_dev')}` })).status === 401);
    const words = (group, stored) => JSON.stringify({ happened: 'The list of leads stayed empty after I pressed the filter.', severity: 'annoying', page: '/staff/leads?q=secret', portal: 'staff', group, stored }), bugs = () => sql('select count(*) from app.bug_report');
    const send = (path, key, fields, picture, headers) => { const fd = new FormData(); for (const [k, v] of Object.entries(fields)) fd.set(k, v); if (picture) fd.set('shot', new Blob([picture], { type: 'image/png' }), 'x.png'); return get(path, { method: 'POST', body: fd, headers: { origin: BASE, 'idempotency-key': key, ...headers } }); };
    for (const [where, path, headers] of [['website', '/api/bug-report', {}], ['app', '/api/m/v1/staff/bug-report', team]]) {
      const group = randomUUID(), key = randomUUID(), had = Number(bugs()), s1 = await send(path, key, { group }, png, headers), s2 = await send(path, key, { group }, png, headers), shot = JSON.parse(s1.body).data?.shot;
      const r1 = await send(path, randomUUID(), { report: words(group, [shot]) }, null, headers), r2 = await send(path, randomUUID(), { report: words(group, [shot]) }, null, headers);
      ok(`a bug report with a picture sent ahead is saved once from the ${where}`, s1.status === 200 && s2.body === s1.body && r1.status === 200 && r2.body === r1.body && Number(bugs()) === had + 1 && sql('select page_path || jsonb_array_length(screenshots) from app.bug_report order by number desc limit 1') === '/staff/leads1', `${s1.status} ${s1.body.slice(0, 200)} ${r1.status} ${r1.body.slice(0, 200)} ${bugs()}`);
    }
    const bug = sql('select id from app.bug_report order by number desc limit 1'), seen = await onApp('file', { kind: 'bug', id: bug, n: 0 });
    ok('the app shows the picture of a report', seen.ok && seen.data.type === 'image/png' && Buffer.from(seen.data.base64, 'base64').equals(png), JSON.stringify(seen).slice(0, 200));
    ok('the app lists the reports and an Admin sets the status', (await onApp('bug-reports', {})).ok && (await onApp('bug-reports/save', { id: bug, status: 'triaged', note: 'Seen' })).ok && sql(`select status from app.bug_report where id = '${bug}'`) === 'triaged');
    ok('a file that is no picture is refused', (await send('/api/bug-report', randomUUID(), { group: randomUUID() }, Buffer.from('<svg></svg>'), {})).status === 400);
    ok('a picture without a signed-in person is turned away', (await send('/api/m/v1/staff/bug-report', randomUUID(), { group: randomUUID() }, png, { ...team, authorization: '' })).status === 401 && (await send('/api/bug-report', randomUUID(), { group: randomUUID() }, png, { cookie: '' })).status === 401); }
  ok('the staff chat page shows the visitor message', page.body.includes('Hello from the smoke run'));
  await submit(`/staff/inbox?show=all&open=chat:${chatId}`, page.body, (f) => f.includes('value="chat_reply"'), { body: 'Hello. A person here. How can we help?' });
  chat = JSON.parse((await get('/api/chat')).body);
  ok('the staff reply appears in the visitor chat and closes the to-do', chat.messages.at(-1).sender === 'staff' && chat.messages.at(-1).body.includes('A person here') && sql(`select count(*) from pb.todo where dedupe = 'chat:${chatId}' and done_at is null`) === '0');
  // 0151: one conversation a person. Somebody types Amy's address in the contact form: suggested, linked by a person, undone
  { const form = sql(`insert into pb.lead (name, email, source, form, message, path) values ('Form Writer', 'amy@example.test', 'form', 'contact', 'Smoke: may I ask something?', '/contact') returning id`), at = `/staff/inbox?open=lead:${form}`, mark = (act) => (f) => f.includes('value="inbox_mark"') && f.includes(`value="${act}"`);
    page = await get('/staff/inbox?q=may+I+ask'); ok('the inbox search finds a contact form by its words', page.body.includes('Form Writer') && page.body.includes(`open=lead:${form}`));
    page = await get(at); ok('the form opens with its message and Amy is only suggested', page.body.includes('Smoke: may I ask something?') && page.body.includes('value="not_them"') && !page.body.includes('value="unlink"'));
    await submit(at, page.body, mark('link'), {}); page = await get(at);
    ok('after a yes it is one conversation with her support messages', page.body.includes('value="unlink"') && page.body.includes('Their conversations') && page.body.includes(`open=support:${amyId}`));
    page = await get(`/staff/cardholders/${amyId}?tab=history`); ok('her history has the form and the support messages', page.body.includes('Smoke: may I ask something?') && page.body.includes('It has arrived now.'));
    page = await get(at); await submit(at, page.body, mark('unlink'), {}); page = await get(at); ok('undone, and not suggested again', !page.body.includes('value="unlink"') && !page.body.includes('value="not_them"'));
    await submit(at, page.body, mark('take'), {}); page = await get(at); ok('Take it on a contact form makes them the owner of the lead', sql(`select owner_id is not null from pb.lead where id = '${form}'`) === 't' && page.body.includes('value="give_back"'));
    await submit(at, page.body, mark('give_back'), {}); page = await get(at);
    await submit(at, page.body, mark('no_answer'), {}); ok('no answer needed: it is not in the waiting list', !(await get('/staff/inbox')).body.includes(`open=lead:${form}`));
    // a message that comes while they read is not marked with the others
    const wrote = (body) => sql(`insert into pb.chat_message (chat_id, sender, body) values ('${chatId}', 'visitor', '${body}'); update pb.chat set last_in_at = now() where id = '${chatId}'`), ch = `/staff/inbox?open=chat:${chatId}`;
    wrote('Smoke: thank you'); page = await get(ch); wrote('Smoke: one more question'); await submit(ch, page.body, mark('no_answer'), {});
    page = await get(ch); ok('the message that came while they read still waits', page.body.includes('Smoke: one more question') && page.body.includes('value="no_answer"'));
    await submit(ch, page.body, mark('no_answer'), {}); page = await get(ch); ok('pressed again with it on the screen, it waits no more', page.body.includes('value="answer_again"') && !page.body.includes('value="no_answer"')); }
  // and an email from Amy's address: it proves nothing, so her account is only suggested, and nothing in it stands beside the email
  { const mail = (n, from, subject, body, p = {}) => JSON.parse(sql(`select app.mail_in('${JSON.stringify({ ses_id: `smoke-${n}`, message_id: `<smoke-${n}@mail.people.example>`, from, name: 'Email Writer', subject, body, proven: false, ...p })}')`)).thread;
    const m = mail(1, 'amy@example.test', 'Smoke: a question by email', 'Smoke: which coins can I use?'), at = `/staff/inbox?open=email:${m}`, mark = (act) => (f) => f.includes('value="inbox_mark"') && f.includes(`value="${act}"`);
    page = await get(at); ok('an email from a known address is only suggested, and says that the address is not verified', page.body.includes('Smoke: which coins can I use?') && page.body.includes('The address is not verified') && page.body.includes('value="not_them"') && !page.body.includes('<dt>Balance</dt>'));
    page = await get(`/staff/cardholders/${amyId}?tab=history`); ok('her history has it, marked as not verified', page.body.includes('Smoke: which coins can I use?') && page.body.includes('address not verified'));
    page = await get(at); await submit(at, page.body, mark('link'), {}); page = await get(at);
    ok('after a yes it is one conversation, and still nothing of the account beside it', page.body.includes('value="unlink"') && page.body.includes(`open=support:${amyId}`) && !page.body.includes('<dt>Balance</dt>'));
    const news = mail(2, 'news@shop.example', 'Smoke: our news of the month', 'Smoke: twenty offers', { why: 'list' });
    page = await get('/staff/inbox?show=aside'); ok('a newsletter is under Set aside with its reason', page.body.includes(`open=email:${news}`) && page.body.includes('A newsletter'));
    page = await get('/staff/inbox?q=twenty+offers'); ok('a search finds it and says so', page.body.includes(`open=email:${news}`) && page.body.includes('A newsletter')); }
  page = await get('/staff/reviews');
  ok('staff see the new review', page.body.includes('Smoke review: quick answer'));
  await submit('/staff/reviews', page.body, (f) => f.includes('value="published"'), {});
  await new Promise((r) => setTimeout(r, 5200));
  ok('a published review of a test account never shows on the site', sql(`select status from pb.review`) === 'published' && (await get('/reviews')).body.includes('No reviews yet'));
  sql(`update pb.cardholder set is_test = false where email = 'ref@example.test'`);
  await new Promise((r) => setTimeout(r, 5200));
  x = await get('/reviews');
  ok('a published review of a real account shows as written', x.body.includes('Smoke review: quick answer and a fair price.') && x.body.includes('1 review') && !x.body.includes('ref@example.test') && !/<meta name="robots" content="noindex/.test(x.body));
  sql(`update pb.cardholder set is_test = true where email = 'ref@example.test'`);
  // REQ-076: a setting about money waits for a second Admin, who sees the old and the new value
  page = await get('/admin/settings?q=card_two_person_usd');
  x = await submit('/admin/settings?q=card_two_person_usd', page.body, (f) => f.includes('was:card_two_person_usd'), { 's:number:card_two_person_usd': '9000' });
  ok('a money setting waits for a second Admin', x.body.includes('1 waits for a second Admin') && sql(`select value from pb.setting where key = 'card_two_person_usd'`) === '250');
  page = await get('/admin/settings?q=view_as_minutes');
  x = await submit('/admin/settings?q=view_as_minutes', page.body, (f) => f.includes('was:view_as_minutes'), { 's:number:view_as_minutes': '100000' });
  ok('a value outside the limits is refused in plain words', /from 1 to 240/.test(x.body), x.body.match(/role="alert">[^<]*/)?.[0] ?? '');
  page = await get('/admin/cards?view=approvals');
  ok('the approval shows old and new, and the Admin who asked cannot decide', /<del>[^<]*250/.test(page.body) && page.body.includes('9000') && page.body.includes('Another Admin decides'));
  // a leaderboard prize above the limit of one Admin waits for a second one, and both pages say so
  sql(`insert into pb.leaderboard_prize (month, cardholder_id, place, name, active, cents) select '2025-03-01', id, 1, 'Amy', 5, 79900 from pb.cardholder where email = 'amy@example.test'`);
  page = await get('/admin/cards?view=leaderboard');
  x = await submit('/admin/cards?view=leaderboard', page.body, (f) => f.includes('card_prize_decide') && f.includes('>Yes, approve<'), {});
  page = await get('/admin/cards?view=approvals');
  ok('a prize above the limit waits for a second Admin under its own label', x.body.includes('Waiting for a second Admin') && page.body.includes('Leaderboard prize') && page.body.includes('$799.00') && sql(`select status from pb.leaderboard_prize where month = '2025-03-01'`) === 'waiting', x.body.match(/role="(?:alert|status)">[^<]*/)?.[0] ?? '');
  page = await get('/admin/money');
  ok('the money page lists the rule, the code and the invoice', page.body.includes('Test tax') && page.body.includes('SMOKE10') && page.body.includes(inv[1]));
  await submit('/admin/money', page.body, (f) => f.includes('value="promo_save"') && f.includes('name="code"'), { code: 'form20', 'n:pct': '20', max_uses: '', expires_at: '', business_id: '' });
  ok('an Admin adds a promo code through the form', sql(`select pct::numeric(5,2) from pb.promo_code where code = 'FORM20'`) === '20.00');
  page = await get('/admin/referrals');
  x = await submit('/admin/referrals', page.body, (f) => f.includes('name="rate_pct"') && f.includes('name="code"'), { name: 'Form Partner', code: 'formp1', email: '', rate_pct: '5' });
  ok('adding a partner shows their private page link once and stores only a hash', /\/partners\/formp1\/[A-Za-z0-9_-]{20,}/.test(x.body) && sql(`select key_hash ~ '^[0-9a-f]{64}$' from pb.referral_partner where code = 'formp1'`) === 't', x.body.slice(0, 200));
  page = await get('/admin/campaigns');
  ok('the campaigns page counts who agreed to news', page.body.includes('1 person agreed to news'));
  await submit('/admin/campaigns', page.body, (f) => f.includes('value="campaign_save"'), { name: 'Smoke news', subject: 'Smoke news from PiggyBank', heading: 'Something new', body: 'A first paragraph for the smoke run.\n\nA second one.', button_label: 'See the fees', button_path: '/fees', promo_code: 'SMOKE10', audience: 'all' });
  page = await get('/admin/campaigns');
  await submit('/admin/campaigns', page.body, (f) => f.includes('value="sending"'), {});
  await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
  await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
  ok('the campaign goes once, only to who agreed, in the brand theme with an unsubscribe link and the code', sql(`select count(*) || ':' || bool_and(html like '%/email/logo.png%alt="PiggyBank"%' and html like '%Unsubscribe%' and html like '%SMOKE10%' and html like '%/fees%') || ':' || min(to_address) || ':' || min(status) from pb.notification_outbox where code = 'marketing_campaign'`) === '1:true:news@example.test:sent'
    && sql(`select status from pb.campaign where name = 'Smoke news'`) === 'sent');
  ok('usage is metered', sql(`select string_agg(meter, ',' order by meter) from pb.usage_day where units > 0`) === 'ai,campaign,chat,email,push' && (await get('/admin/usage')).body.includes('AI replies today'));

  // the account pages with content, then every one of them at four widths (REQ-078; account-smoke.mjs)
  const rich = await accountFlows({ ok, get, submit, sql, jar, signed, session: (sid) => signSid(COOKIE_SECRET, sid), BASE, strangerJar: amyNow, tick: () => get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } }) });
  // a six-figure balance: every figure on the account and Admin pages has to fit (the layout checks below read it)
  sql(`select app._post('smoke:six', 'topup', '${rich.id}', null, null, 'Test top-up', jsonb_build_array(jsonb_build_object('k', 'funding', 'c', -76543218), jsonb_build_object('k', 'holder', 'h', '${rich.id}', 'c', 76543218)))`);
  if (!process.env.PB_SMOKE_HOLD) await accountLayout({ ok, sql, BASE, UA, who: rich, shots: process.env.PB_ACCOUNT_SHOTS });

  // screenshots at 375 and 1440 of the new card, rewards, social and broadcast screens (CI only: SCREENS=1 with the PR label full or e2e)
  if (process.env.SCREENS === '1') {
    const { chromium } = createRequire(`${process.env.PW_DIR ?? '/tmp/pw'}/x.js`)('playwright');
    const browser = await chromium.launch(process.env.PB_CHROMIUM ? { executablePath: process.env.PB_CHROMIUM } : {});
    const AXE_SRC = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
    const outDir = `${ROOT}screens`; mkdirSync(outDir, { recursive: true });
    const staffCookies = [...jar].filter(([k]) => k !== 'pb_acct_dev').map(([name, value]) => ({ name, value, url: BASE }));
    const SHOTS = [['card', '/account/cards', 'acct'], ['rewards', '/account/rewards', 'acct'], ['rewards-admin', '/admin/cards?view=redemptions', 'staff'], ['broadcast', '/admin/cards?view=broadcasts', 'staff'],
      ['social-queue', '/admin/social?view=queue', 'staff'], ['social-new', '/admin/social?view=new', 'staff'], ['social-channels', '/admin/social?view=channels', 'staff'], ['social-answers', '/admin/social?view=answers', 'staff'],
      ['social-results', '/admin/social?view=report', 'staff'], ['social-staff-portal', '/staff/social?view=queue', 'staff'],
      ['public-home', '/', 'public'], ['public-fees', '/fees', 'public'], ['public-how', '/how-it-works', 'public'], ['public-faq', '/faq', 'public'], ['public-contact', '/contact', 'public'], ['public-sign-in', '/account/sign-in', 'public'],
      ['staff-today', '/staff', 'staff'], ['staff-inbox', '/staff/inbox', 'staff'], ['staff-live-now', '/staff/live-now', 'staff'], ['staff-visitors', '/staff/visitors', 'staff'], ['staff-bug-reports', '/staff/bug-reports', 'staff'], ['staff-agents', '/staff/agents', 'staff'], ['admin-agents', '/admin/agents', 'staff'], ['admin-kpis', '/admin/kpis', 'staff'], ['admin-reports', '/admin/reports', 'staff']];
    for (const [w, h] of [[375, 812], [1440, 900]]) {
      for (const who of ['acct', 'staff', 'public']) {
        const ctx = await browser.newContext({ viewport: { width: w, height: h }, userAgent: UA, bypassCSP: true });
        if (who !== 'public') await ctx.addCookies(who === 'acct' ? [{ name: 'pb_acct_dev', value: amyNow, url: BASE }] : staffCookies);
        const pg = await ctx.newPage();
        for (const [name, path] of SHOTS.filter((x) => x[2] === who)) {
          const resp = await pg.goto(BASE + path, { waitUntil: 'load' });
          await pg.waitForTimeout(400);   // fonts and the first paint settle; pages that update live never go quiet, so not networkidle
          const m = await pg.evaluate(() => {
            const over = document.documentElement.scrollWidth - window.innerWidth;
            const wide = over > 1 ? [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).slice(0, 4).map((e) => `${e.tagName.toLowerCase()}.${String(e.className).slice(0, 40)}`) : [];
            return { over, wide, h1: document.querySelectorAll('h1').length };
          });
          await pg.screenshot({ path: `${outDir}/${name}-${w}.png`, fullPage: true });
          ok(`${name} at ${w}px answers 200 with one h1`, resp?.status() === 200 && m.h1 === 1, `${resp?.status()} h1=${m.h1}`);
          ok(`${name} at ${w}px has no sideways scroll`, m.over <= 1, `${m.over}px too wide: ${m.wide.join(' ')}`);
          // accessibility: axe, WCAG 2 A and AA, serious and critical findings fail the run
          await pg.addScriptTag({ content: AXE_SRC });
          // a bar that is still fading in has no colours to measure yet
          await pg.evaluate(() => Promise.race([Promise.allSettled(document.getAnimations().filter((a) => a.effect?.getComputedTiming().endTime !== Infinity).map((a) => a.finished)), new Promise((r) => { setTimeout(r, 4000); })]));
          const bad = await pg.evaluate(async () => (await globalThis.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.filter((x) => x.impact === 'serious' || x.impact === 'critical').map((x) => `${x.id} x${x.nodes.length}`));
          ok(`${name} at ${w}px has no serious accessibility problem (axe)`, bad.length === 0, bad.join(', '));
        }
        await ctx.close();
      }
    }
    // the header search: the key opens it, a word finds the page, Enter goes there
    for (const [w, h] of [[375, 812], [1440, 900]]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, userAgent: UA, bypassCSP: true });
      const pg = await ctx.newPage();
      await pg.goto(BASE + '/how-it-works', { waitUntil: 'load' });
      await pg.waitForTimeout(1200);   // the page hydrates before the button works
      await pg.getByTestId('site-search').click();
      await pg.getByRole('combobox').fill('fees');
      const opt = pg.getByRole('option').first();
      await opt.waitFor({ timeout: 5000 });
      await pg.getByRole('combobox').press('Enter');
      await pg.waitForURL(/\/fees$/, { timeout: 8000 }).catch(() => undefined);
      ok(`the header search at ${w}px finds the fees page and opens it`, new URL(pg.url()).pathname === '/fees', pg.url());
      await ctx.close();
    }
    await browser.close();
  }
  // REQ-079: one person's whole life with the bot, through the webhook
  const life = await botLife({ BASE, get, submit, jar, sql, ok, hook: (b) => hook(b, WEBHOOK_SECRET), signed, secret: WEBHOOK_SECRET, logFile: TG_LOG, biz: bizJar, tick: () => get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } }) });
  page = await get('/admin/telegram');
  ok('the Admin page of the bot shows its groups', page.status === 200 && page.body.includes('Test group'), String(page.status));
  r = await submit('/admin/telegram', page.body, (f) => f.includes('Set it now'), {});
  ok('one button writes the bot profile to Telegram', r.body.includes('are set') && readFileSync(TG_LOG, 'utf8').includes('"kind":"profile"'), r.body.replace(/<[^>]+>/g, ' ').slice(0, 200));
  { // the same button and the passkeys page in the phone app
    const app = async (path, body = {}, auth = `Bearer ${jar.get('pb_staff_dev')}`) => JSON.parse((await get(`/api/m/v1/${path}`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', authorization: auth, 'x-pb-build': '99', cookie: '' } })).body);
    const set = await app('admin/telegram/setup'), keys = await app('staff/passkeys'), gone = await app('staff/passkeys/remove', { id: 'none' });
    ok('the app writes the bot profile too', set.ok === true && set.data.say.includes('are set'), JSON.stringify(set).slice(0, 160));
    ok('the app lists my passkeys and refuses to remove one that is not mine', keys.ok === true && Array.isArray(keys.data.keys) && gone.ok === false, JSON.stringify([keys, gone]).slice(0, 200));
    ok('nothing of it without a sign-in', (await app('admin/telegram/setup', {}, '')).code === 'auth' && (await app('staff/passkeys', {}, '')).code === 'auth');
  }
  page = await get('/staff/inbox?show=all&open=telegram:555010200');
  const photoAt = /\/staff\/inbox\/file\/[0-9a-f-]{36}/.exec(page.body)?.[0];
  r = await get(photoAt ?? '/staff/inbox/file/none');
  ok('the team opens a photo sent to the bot', r.status === 200 && r.headers.get('content-type') === 'image/png', String(r.status));
  { // REQ-084: the same photo in the phone app, and nothing without the team's sign-in or for a kind that does not exist
    const file = (body, auth = `Bearer ${jar.get('pb_staff_dev')}`) => get('/api/m/v1/staff/file', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', authorization: auth, 'x-pb-build': '99', cookie: '' } });
    const id = photoAt?.split('/').pop(), a = await file({ kind: 'sent', id }), j = JSON.parse(a.body);
    ok('the app opens a photo sent to the bot', a.status === 200 && j.data?.type === 'image/png' && j.data.base64.length > 20, a.body.slice(0, 160));
    const support = sql('select id from pb.support_photo order by created_at desc limit 1'), b = support ? await file({ kind: 'photo', id: support }) : null;
    ok('the app opens a photo a cardholder sent to support', b?.status === 200 && JSON.parse(b.body).data?.type === 'image/png', b?.body.slice(0, 160) ?? 'no photo in the test data');
    ok('a photo needs the sign-in of the team, and a known kind', (await file({ kind: 'sent', id }, '')).status === 401 && (await file({ kind: 'constructor', id })).status === 400);
  }

  // REQ-080 the team's desk: long names and every kind of waiting work, so the lists are looked at full, not empty
  sql(`insert into pb.lead (name, email, source, form, status) values ('Bartholomew Featherstonehaugh-Cholmondeley the Third', 'bartholomew.featherstonehaugh.cholmondeley.the.third@mail.example.test', 'form', 'contact', 'new'), ('Zoe', 'zoe@example.test', 'form', 'contact', 'new');
       insert into pb.todo (title, due) values ('Call the courier about the parcel that was returned to the sender twice and ask for a new date', (now() - interval '2 days')::date), ('Short one', null);
       insert into pb.townhall (title, starts_at, link, agenda, created_by) select 'December townhall', now() + interval '3 days', 'https://meet.example.test/room', E'What shipped\nWhat is next\nQuestions', id from pb.staff limit 1;
       insert into pb.job_application (posting_id, name, email, note) select id, 'Robin Applicant', 'robin@example.test', 'I have answered customers for six years.' from pb.job_posting limit 1`);
  // documents to sign: write, send, sign as the person, keep the PDF
  page = await get('/admin/documents');
  await submit('/admin/documents', page.body, (q) => q.includes('value="esign_publish"'), { title: 'Welcome letter', body: '# Welcome letter\nDear {{name}},\n\n## Your start\nYou start on {{start_date}} as {{role}}.\n- Bring a smile\n- Bring questions' });
  page = await get('/admin/documents');
  ok('a published document asks for its own fields', page.body.includes('name="f:start_date"') && page.body.includes('name="f:role"') && !page.body.includes('name="f:name"'));
  x = await submit('/admin/documents', page.body, (q) => q.includes('name="f:start_date"'), { kind: 'welcome_letter', name: 'Robin Applicant', email: 'robin@example.test', 'f:start_date': 'January 4', 'f:role': 'Support agent' });
  const signPath = x.body.match(/\/sign\/[A-Za-z0-9_-]{20,}/)?.[0] ?? '/sign/none';
  ok('the document goes out with a private link by email', signPath !== '/sign/none' && sql(`select count(*) from pb.notification_outbox where code = 'sign_request' and to_address = 'robin@example.test' and html like '%${signPath}%'`) === '1', x.body.slice(0, 200));
  const outside = async (p) => { const q = await fetch(BASE + p, { redirect: 'manual' }); return { status: q.status, headers: q.headers, body: await q.text() }; };
  let doc = await outside(signPath);
  ok('the signer reads the filled text on a page no search engine sees', doc.status === 200 && doc.body.includes('January 4') && doc.body.includes('Support agent') && /noindex/.test(doc.headers.get('x-robots-tag') ?? '') && (await outside('/sign/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')).status === 404);
  await submit(signPath, doc.body, (q) => q.includes('name="signed_name"'), { signed_name: 'Someone Else', consent: 'on' });
  ok('another name does not sign', sql(`select count(*) from app.signature`) === '0');
  await submit(signPath, doc.body, (q) => q.includes('name="signed_name"'), { signed_name: 'robin applicant', consent: 'on' });
  await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
  const reqId = sql(`select id from app.sign_request where status = 'signed' and document_id is not null`);
  const pdf = await fetch(`${BASE}/admin/documents/file/${reqId}`, { headers: { cookie: cookie() } }), bytes = Buffer.from(await pdf.arrayBuffer());
  ok('the signed copy is a PDF for an Admin only', pdf.status === 200 && bytes.subarray(0, 5).toString() === '%PDF-' && (await outside(`/admin/documents/file/${reqId}`)).status !== 200, `${reqId} ${pdf.status}`);
  { const { PDFDocument } = await import('pdf-lib'), d = await PDFDocument.load(bytes, { updateMetadata: false }); ok('the file names PiggyBank as its maker and carries the certificate page', d.getCreator() === 'PiggyBank' && d.getProducer() === 'PiggyBank' && d.getPageCount() === 2, `${d.getCreator()} ${d.getPageCount()}`); }
  // a PDF to sign, the whole path: upload, find the places, fill, send to two people, sign typed and drawn, the signed PDF with its certificate
  {
    const { samplePdf } = await import('@almash/kit/sign-docs/sample'), { PDFDocument } = await import('pdf-lib'), { deflateSync } = await import('node:zlib');
    const post = async (path, body, head = {}) => { const r = await fetch(BASE + path, { method: 'POST', body: body instanceof FormData ? body : JSON.stringify(body), headers: { origin: BASE, ...(body instanceof FormData ? {} : { 'content-type': 'application/json' }), ...head } }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
    const team = { cookie: cookie() }, phoneHead = { authorization: `Bearer ${jar.get('pb_staff_dev')}`, 'x-pb-build': '99' }, app = (path, body = {}) => post(`/api/m/v1/staff/documents${path}`, body, phoneHead);
    const people = [{ name: 'Una First', email: 'una@example.test' }, { name: 'Duo Second', email: 'duo@example.test' }], form = new FormData();
    form.set('title', 'Service agreement'); form.set('signers', JSON.stringify(people)); form.set('file', new File([await samplePdf()], 'agreement.pdf', { type: 'application/pdf' }));
    ok('a PDF from another website, or without a sign-in, is refused', (await post('/api/staff/sign-doc', form, { ...team, origin: 'https://evil.example.test' })).status === 403 && (await post('/api/staff/sign-doc', form)).status === 401);
    const made = await post('/api/staff/sign-doc', form, team), id = made.id, api = `/api/staff/sign-doc/${id}`;
    ok('a PDF is uploaded', made.ok === true && /^[0-9a-f-]{36}$/.test(id ?? ''), JSON.stringify(made));
    const seen = (await app('/open', { id })).data, drawn = (await app('/page', { id, page: 1 })).data;
    ok('the app gets the places found in it and its pages as pictures', seen?.found?.length >= 5 && seen.shapes.length === 2 && seen.found.some((f) => f.kind === 'signature') && seen.found.some((f) => f.who === 'us' && f.value === 'una@example.test') && Buffer.from(drawn?.base64 ?? '', 'base64').subarray(0, 2).toString('hex') === 'ffd8', JSON.stringify(seen ?? {}).slice(0, 300));
    ok('the app lists it, and its raw writes stay shut', (await app('')).data?.rows.some((r) => r.id === id) && (await post('/api/m/v1/staff/do', { tier: 'staff', name: 'sign_doc_act', p: { id, what: 'withdraw' } }, phoneHead)).ok === false);
    ok('its pages open for the team', /Check every place/.test((await get(`/staff/documents/${id}`)).body) && /PDFs to sign/.test((await get('/staff/documents')).body));
    const fields = seen.found.map((f) => ({ ...f, n: undefined })).concat({ id: 'z1', kind: 'signature', who: 'signer', n: 1, page: 2, x: 0.1, y: 0.7, w: 0.3, h: 0.05 }, { id: 'z2', kind: 'date', who: 'signer', n: 1, page: 2, x: 0.5, y: 0.7, w: 0.3, h: 0.03 });
    const saved = await post(api, { what: 'save', title: 'Service agreement', after_note: 'Set up the account', signers: people, fields }, team), went = await post(api, { what: 'send', updated_at: saved.updated_at }, team);
    ok('it is saved and sent', saved.ok === true && went.ok === true && went.lost.length === 0, JSON.stringify([saved, went]));
    const link = (who) => /\/sign\/pdf\/([0-9a-f]{64})/.exec(sql(`select html from pb.notification_outbox where code = 'document_to_sign' and to_address = '${who}@example.test' and status <> 'sent'`))?.[1] ?? 'none', una = link('una'), duo = link('duo');
    const at = await outside(`/sign/pdf/${una}`), shut = await outside(`/sign/pdf/${'0'.repeat(64)}`);
    ok('each signer has a private page that no search engine sees', una !== duo && at.status === 200 && at.body.includes('Service agreement') && !at.body.includes('Duo Second') && /noindex/.test(at.headers.get('x-robots-tag') ?? '') && /wasm-unsafe-eval/.test(at.headers.get('content-security-policy') ?? '') && shut.status === 404, `${at.status} ${shut.status}`);
    const sha = sql(`select sent_sha256 from app.sign_doc where id = '${id}'`), consent = { consent: true, file_sha256: sha }, need = fields.filter((f) => f.kind === 'text' && f.who === 'signer').map((f) => [f.id, '12 King St']);
    ok('a wrong name does not sign', (await post(`/api/sign/${una}`, { what: 'sign', method: 'typed', signed_name: 'Someone Else', values: Object.fromEntries(need), ...consent })).ok === false);
    const typed = await post(`/api/sign/${una}`, { what: 'sign', method: 'typed', signed_name: 'Una First', values: Object.fromEntries(need), ...consent });
    // a drawing: a line across a small picture with a clear ground
    const w = 300, h = 90, rows = Buffer.alloc((w * 4 + 1) * h), crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
    for (let x = 20; x < 280; x++) for (let t = 0; t < 4; t++) rows[(20 + Math.round(x / 6) + t) * (w * 4 + 1) + 1 + x * 4 + 3] = 255;
    const chunk = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(data.length); c.writeUInt32BE(crc(b)); return Buffer.concat([n, b, c]); }, head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 6;
    const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]).toString('base64');
    const byHand = await post(`/api/sign/${duo}`, { what: 'sign', method: 'drawn', drawing: `data:image/png;base64,${png}`, signed_name: 'Duo Second', values: {}, ...consent });
    ok('one signs by typing and one by drawing', typed.ok === true && byHand.ok === true && sql(`select status from app.sign_doc where id = '${id}'`) === 'signed', JSON.stringify([typed, byHand]));
    await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
    const copy = await fetch(`${BASE}${api}?what=signed`, { headers: team }), own = Buffer.from(await copy.arrayBuffer()), theirs = await fetch(`${BASE}/api/sign/${una}`), phoneCopy = (await app('/file', { id, signed: true })).data;
    if (process.env.PB_SIGN_PDF) writeFileSync(process.env.PB_SIGN_PDF, own);
    const pages = own.subarray(0, 5).toString() === '%PDF-' ? (await PDFDocument.load(own, { updateMetadata: false })).getPageCount() : 0;
    ok('the signed PDF has its certificate page, the same file for the team, the signer and the app', pages === 3 && own.equals(Buffer.from(await theirs.arrayBuffer())) && own.equals(Buffer.from(phoneCopy?.base64 ?? '', 'base64')) && (await outside(`${api}?what=signed`)).status === 401, `${copy.status} ${pages}`);
    ok('both signers and the sender are told, and the To do is there', sql(`select count(*) from pb.notification_outbox where code in ('document_signed', 'staff_document_signed')`) === '3' && sql(`select count(*) from pb.todo where url = '/staff/documents/${id}' and title like '%Set up the account%'`) === '1');
    // for a person or a browser: a draft and one that waits for a signature
    const wait = await post('/api/staff/sign-doc', form, team), found = (await app('/open', { id: wait.id })).data.found.concat({ id: 'z1', kind: 'signature', who: 'signer', n: 1, page: 2, x: 0.1, y: 0.7, w: 0.3, h: 0.05 }), kept = await post(`/api/staff/sign-doc/${wait.id}`, { what: 'save', fields: found }, team);
    await post(`/api/staff/sign-doc/${wait.id}`, { what: 'send', updated_at: kept.updated_at }, team);
    pdfs = { signed: id, waiting: wait.id, draft: (await post('/api/staff/sign-doc', form, team)).id, link: `/sign/pdf/${(await post(`/api/staff/sign-doc/${wait.id}`, { what: 'link', signer: sql(`select id from app.sign_doc_signer where doc_id = '${wait.id}' and place = 0`) }, team)).url?.split('/').pop()}`, signedLink: `/sign/pdf/${una}` };
  }
  // an interview: the invitation goes out once, the result is kept
  page = await get('/admin/careers');
  await submit('/admin/careers', page.body, (q) => q.includes('Send the invitation'), { at: `${new Date(Date.now() + 5 * 86400_000).toISOString().slice(0, 10)}T10:30`, minutes: '30', place: 'https://meet.example.test/interview' });
  ok('an applicant is invited by email with the time in Toronto', sql(`select count(*) from pb.notification_outbox where code = 'interview_invite' and to_address = 'robin@example.test' and html like '%10:30, Toronto time%'`) === '1', sql(`select string_agg(code, ',') from pb.notification_outbox where to_address = 'robin@example.test'`));

  // the people outside the team, for the browser crawl below: a second document still waiting for its signature, and an investor
  page = await get('/admin/documents');
  x = await submit('/admin/documents', page.body, (q) => q.includes('name="f:start_date"'), { kind: 'welcome_letter', name: 'Robin Applicant', email: 'robin@example.test', 'f:start_date': 'January 4', 'f:role': 'Support agent' });
  const openSign = x.body.match(/\/sign\/[A-Za-z0-9_-]{20,}/g)?.find((p) => p !== signPath) ?? '/sign/none', investorKey = randomBytes(32).toString('base64url');
  sql(`with i as (insert into app.investor (name, email) values ('Ivy Investor', 'ivy@example.test') returning id) insert into app.investor_session (token_sha256, investor_id, expires_at) select '${createHash('sha256').update(investorKey).digest('hex')}', id, now() + interval '1 day' from i`);
  const outsiders = [
    { who: 'a business admin', cookies: [['pb_acct_dev', bizJar]], paths: ['/account/business'] },
    { who: 'an investor', cookies: [['piggybank-investor', investorKey]], paths: ['/investor', '/investor/documents', '/investor/updates', '/investor/read/business-plan', '/investor/read/forecast', '/investor/read/features', '/investor/read/pitch-deck', '/investor/read/portal-guide'] },
    { who: 'a visitor with a private link', cookies: [], paths: ['/investor/sign-in', signPath, openSign, `/partners/smoke1/${PARTNER_KEY}`] }];
  ok('an investor reads the plan without the names of our files', await (async () => { const b = await (await fetch(`${BASE}/investor/read/business-plan`, { headers: { cookie: `piggybank-investor=${investorKey}` } })).text(); return b.includes('In short') && !b.includes('docs/') && (await get('/admin/deck/business-plan')).body.includes('docs/product/'); })());
  ok('an investor reads the deck and the updates without our file names or build notes', await (async () => { const read = async (p) => { const b = await (await fetch(`${BASE}${p}`, { headers: { cookie: `piggybank-investor=${investorKey}` } })).text(); return b.slice(b.indexOf('<main'), b.indexOf('</main>') + 7).replace(/<script[\s\S]*?<\/script>/g, ''); };
    const deck = await read('/investor/read/pitch-deck'), news = await read('/investor/updates'); return deck.includes('Where we are today') && !/docs\/|release notes|migration/i.test(deck) && news.includes('Guides, training and investor pages') && !/docs\/|migration|schema/i.test(news); })());
  ok('the investor home opens on the documents, not on a note that they are being prepared', await (async () => { const b = await (await fetch(`${BASE}/investor`, { headers: { cookie: `piggybank-investor=${investorKey}` } })).text(); return b.includes('/investor/read/business-plan') && !/being prepared/i.test(b); })());
  ok('the app lists and opens the same documents as the investor pages, and nothing without a sign-in', await (async () => {
    const app = async (path, body, key = investorKey) => { const r = await fetch(`${BASE}/api/m/v1/investor/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-pb-build': '99', ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(body) }); return { status: r.status, j: await r.json() }; };
    const site = await (await fetch(`${BASE}/investor/documents`, { headers: { cookie: `piggybank-investor=${investorKey}` } })).text(), list = (await app('home', {})).j.data?.reading ?? [], out = await app('read', { slug: 'business-plan' }, null);
    for (const d of list) { const a = await app('read', { slug: d.slug }); if (!(a.j.data?.blocks.length > 0) || /docs\//.test(JSON.stringify(a.j.data)) || !site.includes(`/investor/read/${d.slug}`)) return false; }
    return list.length === new Set(site.match(/\/investor\/read\/[a-z-]+/g)).size && list.length > 0 && !out.j.ok && !(await app('read', { slug: 'nothing' })).j.data?.blocks; })());
  // one page for each main search, the "What you get" bar on every family, and the list of facts that are missing (REQ-070)
  { const seo = await get('/sitemaps/pages.xml', { headers: { cookie: '' } }), home = (await outside('/')).body;
    for (const [p, word] of [['/non-kyc-crypto-card', 'email'], ['/virtual-crypto-card', 'virtual'], ['/crypto-debit-card', 'debit'], ['/physical-card', 'physical'], ['/licensing', 'brand']]) {
      const r = await outside(p); ok(`${p} answers its search: one h1, questions, in the sitemap and linked from home`, r.status === 200 && (r.body.match(/<h1/g) ?? []).length === 1 && r.body.includes('"FAQPage"') && r.body.toLowerCase().includes(word) && seo.body.includes(`${p}</loc>`) && home.includes(`href="${p}"`) && !/anonym/i.test(r.body), String(r.status)); }
    for (const p of ['/spend', '/spend/usdt/trc20', '/crypto', '/crypto/bitcoin', '/compare', '/compare/networks/usdt/erc20-vs-trc20', '/in', '/in/portugal', '/guides', '/guides/which-network-to-use', '/virtual-crypto-card', '/non-kyc-crypto-card', '/tiers', '/refer']) { const r = await outside(p); ok(`${p} shows what you get, with a page for each offer`, r.body.includes('What you get') && ['/virtual-crypto-card', '/physical-card', '/tiers', '/refer'].every((h) => r.body.split('What you get')[1].includes(`href="${h}"`))); }
    const list = await get('/admin/seo'); ok('Admin sees which facts are missing, with a link that fills in the form', list.body.includes('Facts still missing') && /subject=own&amp;label=[^"]+#fact/.test(list.body));
    const filled = await get('/admin/seo?subject=own&label=Card%20network'); ok('the form opens with the fact already named', /name="label"[^>]*value="Card network"/.test(filled.body));
    ok('one To-do points to the missing facts', sql(`select count(*) from pb.todo where dedupe = 'seo_facts' and url = '/admin/seo#missing' and done_at is null`) === '1');
    const inv = await (await fetch(`${BASE}/investor/read/pitch-deck`, { headers: { cookie: `piggybank-investor=${investorKey}` } })).text(), ups = await (await fetch(`${BASE}/investor/updates`, { headers: { cookie: `piggybank-investor=${investorKey}` } })).text();
    ok('the pitch deck and the updates of an investor hold no working notes', !/docs\/(product|handoff|changes)|OPEN_QUESTIONS|concierge_on|Built 20/.test(inv + ups) && inv.includes('Revenue model')); }
  {   // an order paid from the balance has no buyer email and no transaction: its invoice used to answer 500
    const ids = sql(`select i.id from pb.invoice i join pb.business_member m on m.business_id = i.business_id join pb.cardholder c on c.id = m.cardholder_id where c.email = 'biz@example.test'`).split('\n').filter(Boolean), bad = [];
    for (const id of ids) { const r = await fetch(`${BASE}/account/business/invoice/${id}`, { headers: { cookie: `pb_acct_dev=${bizJar}`, 'user-agent': UA } }); if (r.status !== 200 || !/pdf/.test(r.headers.get('content-type') ?? '')) bad.push(`${id} ${r.status}`); }
    ok('a business downloads every invoice, also one paid from the card balance', ids.length > 1 && !bad.length && sql(`select count(*) from pb.invoice where network = 'card balance'`) !== '0', bad.join(', ') || `${ids.length} invoices`);
  }
  // PB_SMOKE_HOLD=<file>: write the signed-in sessions there and keep the seeded server up for a person or a browser, until the file is removed
  if (process.env.PB_SMOKE_HOLD) {
    writeFileSync(process.env.PB_SMOKE_HOLD, JSON.stringify({ base: BASE, pdfs, db: DB_ADMIN, settings: SETTINGS, tickSecret: TICK_SECRET, cardholder: amyNow, botLife: life, telegramSecret: WEBHOOK_SECRET, telegramLog: TG_LOG, cardholderWithMoney: rich.jar, rich, business: bizJar, outsiders, staff: Object.fromEntries([...jar].filter(([k]) => k !== 'pb_acct_dev')) }, null, 1));
    console.log(`holding on ${BASE}; remove ${process.env.PB_SMOKE_HOLD} to go on (${passed} passed, ${failed} failed so far)`);
    while (existsSync(process.env.PB_SMOKE_HOLD)) await new Promise((r) => setTimeout(r, 1000));
  }
  // REQ-080: every staff and Admin page in a browser, as each role, at 375 and 1440. A page error, a hydration error or a
  // layout fault fails the run (the pages used to throw "Hydration failed" after every refresh, and nothing noticed)
  {
    const browser = await openBrowser(), cookies = [...jar].filter(([k]) => k !== 'pb_acct_dev');
    const desk = [`/staff/cardholders/${amyId}`, ...['money', 'cards', 'cases', 'history', 'notes', 'actions'].map((t) => `/staff/cardholders/${amyId}?tab=${t}`), `/staff/leads/${lead}`, TG, `/staff/inbox?show=all&open=chat:${chatId}`, `/staff/inbox?show=all&open=support:${amyId}`, `/staff/inbox?show=all&q=amy`, `/staff/inbox?show=all&open=lead:${sql(`select id from pb.lead where name = 'Form Writer'`)}`, '/staff/inbox?show=aside', `/staff/inbox?show=all&open=email:${sql(`select id from pb.mail_thread where subject = 'Smoke: a question by email'`)}`];
    for (const [role, paths] of [['super_admin', [...STAFF_PAGES, ...ADMIN_PAGES, ...desk]], ['admin', ['/admin', '/admin/cards', '/staff', '/admin/settings']], ['support', [...STAFF_PAGES, ...desk]], ['growth', GROWTH_PAGES]]) {
      ownerIs(role);
      const f = await crawl({ browser, base: BASE, cookies, paths });
      ok(`every page for ${role} opens without a page error or a layout fault`, f.length === 0, `${f.length} faults\n    ${f.slice(0, 40).join('\n    ')}`);
    }
    ownerIs('super_admin');
    const small = await crawl({ browser, base: BASE, cookies, widths: [320], paths: ['/staff', '/staff/leads', '/staff/cardholders', '/staff/shipments', '/staff/cases', '/admin', '/admin/cards', '/admin/settings', '/admin/social', '/admin/accounting', '/admin/emails', ...desk] });
    const mid = await crawl({ browser, base: BASE, cookies, widths: [768, 1024], paths: ['/admin/cards', '/admin/profit', '/admin/transparency', '/admin/accounting', '/staff/growth?view=week'] });
    ok('large figures fit at tablet widths too', mid.length === 0, `${mid.length} faults\n    ${mid.slice(0, 20).join('\n    ')}`);
    ok('the dense pages fit the smallest phone, 320 wide', small.length === 0, `${small.length} faults\n    ${small.slice(0, 40).join('\n    ')}`);
    sql(`update pb.cardholder set terms_accepted = (select value #>> '{}' from pb.setting where key = 'terms_version'), deletion_requested_at = null, delete_due_at = null where id = '${rich.id}'`);   // the layout check leaves this person at the terms
    const pops = [...await popups({ browser, base: BASE, cookies, path: '/staff', open: STAFF_POPUPS }), ...await popups({ browser, base: BASE, cookies: [['pb_acct_dev', rich.jar]], path: '/account', open: STAFF_POPUPS.slice(2) }),
      ...await popups({ browser, base: BASE, cookies, path: `/staff/cardholders/${sql("select id from pb.cardholder where telegram_user_id = 555010200")}`, open: [[null, '.akdc']] })];
    ok('Report a bug, What is new, Guide me and Please check open inside the window in words that can be read', pops.length === 0, `${pops.length} faults\n    ${pops.slice(0, 20).join('\n    ')}`);
    // the search pop-up: Report a bug is part of the box, never a pill over the results or the menu
    for (const width of [375, 1440]) {
      const c = await browser.newContext({ viewport: { width, height: 812 } }); await c.addCookies(cookies.map(([name, value]) => ({ name, value, url: BASE })));
      const p = await c.newPage(); await p.goto(`${BASE}/staff`); await p.waitForTimeout(500); await p.keyboard.press('/');
      await p.keyboard.type('amy'); await p.waitForTimeout(1200);
      ok(`the search pop-up covers nothing with a floating button at ${width}`, await p.evaluate(() => { const b = document.querySelector('dialog[open] .akbr-float'), d = b?.closest('dialog')?.getBoundingClientRect(), r = b?.getBoundingClientRect(); return !!r && getComputedStyle(b).position === 'static' && r.left >= d.left && r.right <= d.right && r.height < 60 && r.top >= document.querySelector('.aksr__panel').getBoundingClientRect().bottom && document.querySelector('.aksr__panel').getBoundingClientRect().width >= d.width - 2; }));
      if (process.env.PB_SHOTS) await p.screenshot({ path: `${process.env.PB_SHOTS}/_search-${width}.png` });
      await c.close();
    }
    // What's new: read to its end once, and Report a bug is a row under the card, never a dark pill over the text
    for (const width of [375, 1440]) {
      sql(`delete from pb.staff_release_seen where true`);
      const c = await browser.newContext({ viewport: { width, height: 812 } }); await c.addCookies(cookies.map(([name, value]) => ({ name, value, url: BASE })));
      const p = await c.newPage(), news = p.getByTestId('whats-new'), close = p.getByTestId('whats-new-dismiss'); await p.goto(`${BASE}/staff`); await news.waitFor({ timeout: 8000 }).catch(() => {}); await p.waitForTimeout(600); // it slides in
      ok(`What's new covers nothing with a floating button at ${width}`, await p.evaluate(() => { const b = document.querySelector('dialog.aknew[open] .akbr-float'), k = document.querySelector('dialog.aknew[open] .aknew__card'); return !!b && !!k && getComputedStyle(b).position === 'static' && b.getBoundingClientRect().top >= k.getBoundingClientRect().bottom - 1 && b.getBoundingClientRect().bottom <= innerHeight; }));
      const locked = await close.isDisabled().catch(() => false);
      await p.getByTestId('whats-new-body').evaluate((e) => e.scrollTo(0, e.scrollHeight)).catch(() => {}); await p.waitForTimeout(300); await close.click({ timeout: 3000 }).catch(() => {}); await p.waitForTimeout(500);
      ok(`What's new closes after its end was read at ${width}`, locked && !(await news.isVisible()));
      await c.close();
    }
    const found = await lists({ browser, base: BASE, cookies });
    ok('a list is found in, filtered and sorted, and the order is remembered', found.length === 0, found.join(' | '));
    const tools = await staffTools({ browser, base: BASE, cookies, sql, telegram: 555010077, chat: chatId, lead, ownerIs });
    ok('every staff tool does its job for the role it is for, and only for that role', tools.length === 0, tools.join('\n    '));
    const keep = (o = {}) => fetch(`${BASE}/api/list-sort`, { method: 'POST', body: JSON.stringify({ list: 'team', sort: 'az' }), ...o, headers: { 'user-agent': UA, 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', ...(o.headers ?? {}) } });
    ok('only a signed-in person keeps an order, and only a known one', (await keep()).status === 401 && (await keep({ headers: { cookie: cookie() }, body: JSON.stringify({ list: 'team', sort: 'random' }) })).status === 400 && (await keep({ headers: { cookie: cookie() } })).status === 204);
    sql(`insert into pb.card_case (cardholder_id, type, reason, first_reply_due, decision_due) values ('${amyId}', 'support', 'support', now() - interval '1 hour', now() + interval '1 day')`);
    const late = Number(/(\d+) cases? (?:is|are) late/.exec((await get('/staff')).body)?.[1] ?? 0), listed = ((await get('/staff/cases?status=late')).body.match(/<article class="panel case"/g) ?? []).length;
    ok('Today counts the late cases of the list it opens', late > 0 && late === listed, `${late} on Today, ${listed} in the list`);
    for (const o of outsiders) {
      const f = await crawl({ browser, base: BASE, cookies: o.cookies, paths: o.paths, widths: [320, 375, 1440] });
      ok(`every page for ${o.who} opens without a page error or a layout fault`, f.length === 0, `${f.length} faults\n    ${f.slice(0, 40).join('\n    ')}`);
    }
    await browser.close();
  }
  // view as: an Admin sees the cardholder's pages read only, with no card data, and the database refuses every write
  page = await get(`/staff/cardholders/${amyId}?tab=actions`);
  x = await submit(`/staff/cardholders/${amyId}?tab=actions`, page.body, (f) => f.includes('View account (read only)'), {});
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
  { // the same view in the phone app: a session of its own that reads the account and changes nothing
    const onApp = async (path, token, body) => { const r = await get(`/api/m/v1/${path}`, { ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}), headers: { origin: BASE, cookie: '', 'content-type': 'application/json', 'x-pb-build': '99', authorization: `Bearer ${token}` } }); let d = {}; try { d = JSON.parse(r.body); } catch {} return { status: r.status, ...d }; };
    const mine = jar.get('pb_staff_dev'), start = await onApp('staff/view-as', mine, { id: amyId }), va = start.data?.token ?? '';
    const home = await onApp('home', va), cards = await onApp('account/read', va, { op: 'cards', p: {} });
    ok('an Admin opens the read-only view in the app', start.ok && home.ok && cards.ok, JSON.stringify([start.status, home.status, cards]).slice(0, 300));
    const wrote = () => sql(`select (select count(*) from pb.support_message) || ':' || (select count(*) from pb.concierge_request)`), was = wrote();
    const tries = [['support', { body: 'written in a view' }], ['account/act', { op: 'pause_set', p: { days: 3 } }], ['account/statement', { month: '2026-01', format: 'csv' }], ['notifications', { frequency: 'daily', prefs: {} }], ['push', { token: 'ExponentPushToken[view]', platform: 'ios' }]];
    const no = []; for (const [path, body] of tries) no.push([path, await onApp(path, va, body)]);
    ok('every change in that view is refused', no.every(([, r]) => r.status === 403 && /read-only view/.test(r.error ?? '')) && wrote() === was, JSON.stringify(no).slice(0, 500));
    ok('a cardholder cannot open a view', (await onApp('staff/view-as', jar.get('pb_acct_dev') || 'x', { id: amyId })).status === 401);
    ownerIs('support');
    const sup = await onApp('staff/view-as', mine, { id: amyId });
    ownerIs('super_admin');
    ok('Support cannot open a view', !sup.ok && !sup.data?.token, JSON.stringify(sup).slice(0, 200));
  }
  // reminders: a request that waited goes to the business admin once; the morning summary goes to the team
  sql(`update pb.setting set value = extract(hour from now() at time zone 'America/Toronto')::int::text::jsonb where key = 'digest_morning_hour'; insert into pb.todo (title) values ('Smoke to-do');
       insert into pb.concierge_request (cardholder_id, offer_id, business_id, note, created_at) select c.id, o.id, o.business_id, 'waiting long', now() - interval '6 hours' from pb.cardholder c, pb.offer o where c.email = 'ben2@example.test' and o.title = 'Smoke offer'`);
  const tick = await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
  await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
  ok('reminders go out once, in the brand theme', sql(`select (select count(*) from pb.notification_outbox where code = 'business_request_waiting' and to_address = 'biz@example.test' and html like '%/email/logo.png%alt="PiggyBank"%') || ':' || (select count(*) from pb.notification_outbox where code = 'staff_digest_morning' and to_address = 'owner@example.test')`) === '1:1');
  ok('the tick runs its jobs', tick.status === 200 && JSON.parse(tick.body).jobs.length >= 3, tick.body.slice(0, 200));

  // roles and suspension, decided by the database on every request
  ok('the owner session is live', (await get('/admin')).status === 200);
  ownerIs('support');
  ok('a support role is kept out of Admin', (await get('/admin/settings')).status === 307);
  ok('a support role still has the staff portal', (await get('/staff/leads')).status === 200);
  { const a = await get('/staff/agents'); ok('a support role opens Agents and sees only its own agent, without a switch', a.status === 200 && a.body.includes('data-testid="agent-support"') && !a.body.includes('data-testid="agent-admin"') && !a.body.includes('value="switch"')); }
  ok('and is kept out of the Admin one', (await get('/admin/agents')).status === 307);
  { const w = await widgetsFit(); ok("What's new and Report a bug fit a 360 px phone for a support role (kit portal-widgets-width)", w.code === 0, w.o.slice(0, 2500)); }
  // REQ-081: the growth role. Its menu shows only pages that open, everything else sends it to its desk, and the desk works
  ownerIs('growth');
  const G = '/staff/growth';
  page = await get(G);
  const menu = [...new Set([...(/<aside[\s\S]*?<\/aside>/.exec(page.body)?.[0] ?? '').matchAll(/href="(\/(?:staff|admin)[^"#]*)"/g)].map((m) => m[1].replace(/&amp;/g, '&')))];
  ok('the growth menu has the desk, social and visitors, and nothing of Admin', page.status === 200 && ['/staff/growth', '/staff/social', '/staff/visitors'].every((m) => menu.includes(m)) && !menu.some((m) => m.startsWith('/admin')), menu.join(' '));
  const seen = new Set(), queue = [...menu, G, ...['queue', 'plan', 'new', 'channels', 'answers', 'report'].map((v) => `/staff/social?view=${v}`), ...['links', 'campaigns', 'profile', 'chatgpt', 'ai', 'community', 'channels', 'search'].map((v) => `${G}?view=${v}`)];
  while (queue.length && seen.size < 200) { // every portal link a growth person can see opens
    const p = queue.shift(); if (seen.has(p) || /\/(media|sign-out)/.test(p)) continue; seen.add(p);
    const x = await get(p); ok(`growth opens ${p}`, x.status === 200 && (/\/calendar\//.test(p) ? /^BEGIN:VCALENDAR/ : /<h1/).test(x.body), `${x.status} ${x.headers.get('location') ?? ''}`);
    for (const m of (/<main[\s\S]*/.exec(x.body)?.[0] ?? '').matchAll(/href="(\/(?:staff|admin)[^"#]*)"/g)) queue.push(m[1].replace(/&amp;/g, '&'));   // to the end of the answer: a page that streams sends its content after </main>
  }
  ok('the walk of the growth pages followed the links inside them', ['/staff/academy/', '/staff/growth?view=links&status=', '/staff/social?view=queue&status='].every((l) => [...seen].some((p) => p.startsWith(l))), [...seen].join(' '));
  for (const p of ['/staff', '/staff/leads', '/staff/inbox', '/staff/cardholders', '/staff/todos', '/admin', '/admin/books', '/admin/profit', '/admin/campaigns']) { const x = await get(p); ok(`growth is sent away from ${p}`, x.status === 307, String(x.status)); }
  page = await get(`${G}?view=links`);
  await submit(`${G}?view=links`, page.body, (f) => f.includes('value="growth_link_save"'), { site: 'Smoke directory', kind: 'listing', status: 'live', live_url: 'https://directory.example.test/pig', cost: '25', currency: 'CAD', notes: '', address: '', owner_id: '' });
  await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
  ok('a live link is checked by the tick', sql(`select check_state from pb.growth_link where site = 'Smoke directory'`) === 'ok', sql(`select row_to_json(l) from pb.growth_link l`));
  page = await get(`${G}?view=campaigns`);
  await submit(`${G}?view=campaigns`, page.body, (f) => f.includes('value="growth_campaign_save"'), { name: 'Desk news', subject: 'News from the desk', heading: 'A desk heading', body: 'A text long enough to be a campaign.', button_label: '', button_path: '', promo_code: '', audience: 'all', send_on: '' });
  const cid = sql(`select id from pb.campaign where name = 'Desk news'`);
  page = await get(`${G}?view=campaigns`);
  ok('a campaign has its preview, and no send button for growth', page.body.includes('Preview of Desk news') && !page.body.includes('value="campaign_set"'));
  await submit(`${G}?view=campaigns`, page.body, (f) => f.includes(cid) && f.includes('Send a test to me'), {});
  ok('the test email goes to the person who asked and nobody else', sql(`select string_agg(to_address, ',') from pb.notification_outbox where code = 'campaign_test'`) === 'owner@example.test');
  { // the desk in the phone app: the holidays of the site's calendar, the test email, and no bot page for the growth role
    const app = async (path, body) => JSON.parse((await get(`/api/m/v1/${path}`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', authorization: `Bearer ${jar.get('pb_staff_dev')}`, 'x-pb-build': '99', cookie: '' } })).body);
    const desk = await app('staff/read', { tier: 'staff', name: 'growth', p: { view: 'campaigns' } }), test = await app('staff/growth/campaign-test', { id: cid });
    ok('the app shows the holidays ahead and the days of care', desk.ok === true && desk.data.ahead.length > 0 && desk.data.care.length > 0 && desk.data.campaigns.length > 0, JSON.stringify(desk).slice(0, 160));
    ok('the app sends the test email to the person who asked', test.ok === true && test.data.say.includes('owner@example.test'), JSON.stringify(test).slice(0, 160));
    ok('the app keeps the bot page from the growth role', (await app('admin/telegram/setup', {})).ok === false);
  }
  ownerIs('super_admin');
  // channel links: the click, the cookie and the landing; an unknown one just lands on the home page
  let ch = await fetch(`${BASE}/r/ref_x`, { redirect: 'manual', headers: { 'user-agent': UA } });
  ok('a channel link counts the click and remembers the channel', ch.status === 302 && /pb_ch=ref_x/.test(ch.headers.get('set-cookie') ?? '') && sql(`select clicks from pb.growth_click where channel = 'ref_x'`) === '1', `${ch.status} ${ch.headers.get('set-cookie')}`);
  ch = await fetch(`${BASE}/r/ref_x`, { redirect: 'manual', headers: { 'user-agent': UA, cookie: 'pb_c=no' } });
  ok('no channel cookie after the visit counter was declined', ch.status === 302 && !/pb_ch/.test(ch.headers.get('set-cookie') ?? ''));
  ok('an unknown channel link lands on the home page', (await fetch(`${BASE}/r/ref_nope`, { redirect: 'manual', headers: { 'user-agent': UA } })).headers.get('location')?.endsWith('/') === true);
  // the country is stored only with the proxy's own mark
  const visit = (o, a) => fetch(`${BASE}/api/track`, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': a, ...o }, body: JSON.stringify({ kind: 'page_view', path: '/fees' }) });
  await visit({ 'cf-ipcountry': 'PT' }, `${UA} one`); await visit({ 'cf-ipcountry': 'BR', 'cf-ray': '1-GRU' }, `${UA} two`);
  ok('a visitor country needs the mark of the proxy', sql(`select coalesce(string_agg(distinct country, ','), '') from pb.visitor where country is not null`) === 'BR', sql(`select string_agg(coalesce(country, '-'), ',') from pb.visitor`));
  ok('Visitors names the country under the map', (await get('/staff/visitors')).body.includes('Brazil'));
  // a bill: read from its bytes, stored privately, refused bytes leave nothing behind
  const bill = (bytes, more = {}) => { const fd = new FormData(); for (const [k, v] of Object.entries({ supplier: 'Smoke Hosting', bill_on: '2026-01-05', currency: 'CAD', total: '113.00', tax: '13.00', account: '5200', tax_claim: 'on', ...more })) fd.set(k, v); fd.set('file', new Blob([bytes]), 'x.png'); return get('/admin/books/file', { method: 'POST', body: fd, headers: { origin: BASE } }); };
  x = await bill(Buffer.from('not a picture'));
  ok('a bill that is not a picture or a PDF is refused', x.status === 400 && /JPEG, PNG or PDF/.test(x.body), x.body);
  x = await bill(Buffer.concat([pngBytes, Buffer.from('bill')]));
  const billId = sql(`select id from pb.bill`);
  ok('a bill is saved and its file opens for an Admin only', x.status === 200 && (await get(`/admin/books/file?id=${billId}`)).status === 200 && (await fetch(`${BASE}/admin/books/file?id=${billId}`, { redirect: 'manual' })).status !== 200, x.body);
  page = await get('/admin/licensing');
  x = await submit('/admin/licensing', page.body, (f) => f.includes('What the key is for'), { label: 'Smoke site' });
  const shown = /pbk_[a-z0-9]{8}_[A-Za-z0-9_-]{20,}/.exec(x.body)?.[0];
  ok('an API key is shown once and only its hash is kept', !!shown && sql(`select count(*) from pb.api_key where key_hash = '${createHash('sha256').update(shown ?? '').digest('hex')}'`) === '1' && !(await get('/admin/licensing')).body.includes(shown), x.body.slice(0, 200));
  // the last super admin cannot be suspended; with a second one they can
  { const suspend = `update pb.staff set status = 'suspended' where email = 'owner@example.test'`; let refused = false;
    if (sql(`select count(*) from pb.staff where role = 'super_admin' and status = 'active' and email <> 'owner@example.test'`) === '0') try { sql(suspend); } catch { refused = true; } else refused = true;
    ok('the last super admin cannot be suspended', refused && sql(`select status from pb.staff where email = 'owner@example.test'`) === 'active');
    sql(`insert into pb.staff (email, name, role, password_hash, status) values ('second-owner@example.test', 'Sam Second', 'super_admin', 'x', 'active')`); sql(suspend); }
  const out = await get('/staff');
  ok('a suspended person loses access on the next request', out.status === 307 && (out.headers.get('location') ?? '').includes('/sign-in'), String(out.status));
} catch (e) { failed++; console.log(`FAIL smoke stopped: ${e.stack ?? e}`); console.log(log.slice(-1500)); }

// Recorded, never gated: Lighthouse mobile scores against this same server (LIGHTHOUSE=1, tools in LH_DIR).
if (process.env.LIGHTHOUSE === '1') spawnSync('node', ['tests/lint/lighthouse.mjs'], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, BASE_URL: BASE } });
stop();
rmSync(TG_LOG, { force: true });
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
