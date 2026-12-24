#!/usr/bin/env -S node --experimental-strip-types --no-warnings
// Smoke, SEO audit and end-to-end against the real standalone build and a fresh database, with no browser:
//   1. every public page answers 200 with one h1; a missing page answers 404; private pages are closed
//   2. the kit SEO audit over the sitemap (titles, descriptions, canonicals, JSON-LD, robots, orphans, soft 404)
//   3. the quality gate on the wire: a gated page is indexable and listed, a page below the gate is noindex and unlisted
//   4. Telegram: the button makes a token, the webhook refuses a wrong secret, /start makes one lead tied to the visit
//   5. staff sign-in with password and TOTP through the real forms, a reply from the inbox reaches the (fake) bot,
//      every portal page renders for the role, and a suspended person is out on the next request
// Needs: `next build` done, PB_PGURL (a superuser URL on a Postgres you run), PORT (default 3109).
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { runAudit } from '@almash/kit/src/seo/audit.ts';
import { rankItems } from '@almash/kit/src/search/rank.ts';
import { codeAt } from '@almash/kit/src/auth/totp.ts';
import { hashPassword } from '../../src/lib/auth/password.ts';
import { signMediaToken } from '../../src/integrations/social/media.ts';

const ROOT = new URL('../..', import.meta.url).pathname;
const ADMIN = process.env.PB_PGURL ?? 'postgresql://postgres@127.0.0.1:55409/postgres';
const PORT = process.env.PORT ?? '3109';
const BASE = `http://127.0.0.1:${PORT}`;
const DB = process.env.PB_SMOKE_DB ?? 'pb_smoke';   // its own name per run, so two runs can share one Postgres
const DB_ADMIN = `${ADMIN.replace(/\/[^/]*$/, '')}/${DB}`;
const u = new URL(ADMIN);
const DB_APP = `postgresql://pb_server@${u.host}/${DB}`;
const WEBHOOK_SECRET = randomBytes(24).toString('hex'), TICK_SECRET = randomBytes(24).toString('hex');
const PASSWORD = `smoke-${randomBytes(9).toString('hex')}`;
const PARTNER_KEY = `partner-${randomBytes(12).toString('hex')}`;
const ISSUER_SECRET = randomBytes(32).toString('hex');
const COOKIE_SECRET = randomBytes(32).toString('base64');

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
     insert into pb.pay_address (token, network, address) values ('USDT', 'trc20', 'TEST-RECEIVING-ADDRESS-000001');
     insert into pb.referral_partner (code, name, rate_pct, key_hash) values ('smoke1', 'Smoke Partner', 10, encode(public.digest('${PARTNER_KEY}', 'sha256'), 'hex'));
     insert into pb.lead (email, consent_marketing, source, form) values ('news@example.test', true, 'form', 'contact');`);

// ---------------------------------------------------------------- server
if (!existsSync(`${ROOT}.next/standalone/server.js`)) { console.error('run `next build` first'); process.exit(2); }
cpSync(`${ROOT}.next/static`, `${ROOT}.next/standalone/.next/static`, { recursive: true });
cpSync(`${ROOT}public`, `${ROOT}.next/standalone/public`, { recursive: true });
const OFFLINE = process.env.PB_OFFLINE_TURNSTILE === '1' ? ['--import', `${ROOT}tests/lint/offline-turnstile.mjs`] : [];
const server = spawn('node', [...OFFLINE, 'server.js'], { cwd: `${ROOT}.next/standalone`, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NODE_ENV: 'production', PORT, HOSTNAME: '127.0.0.1',
  APP_URL: BASE, DATABASE_URL: DB_APP, DATA_BACKEND: 'postgres', PB_FAKE_INTEGRATIONS: '1', PB_DEV_INSECURE_COOKIE: '1', SEARCH_SCOPE: 'full',
  PB_COOKIE_SECRET: COOKIE_SECRET, PB_IP_SALT: randomBytes(32).toString('base64'), PB_KEY_ENC: randomBytes(32).toString('base64'),
  TELEGRAM_WEBHOOK_SECRET: WEBHOOK_SECRET, TICK_SECRET, ISSUER_WEBHOOK_SECRET: ISSUER_SECRET,
  // Cloudflare's published Turnstile test keys: they pass only the dummy token below, so the forms run with the bot check on, as in production
  TURNSTILE_SITE_KEY: '1x00000000000000000000AA', TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA' } });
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
  const PUBLIC = ['/', '/how-it-works', '/fees', '/faq', '/about', '/guide', '/contact', '/play', '/careers', '/careers/support-agent', '/legal/privacy', '/legal/terms', '/legal/cancellation', '/legal/cookies', '/spend', '/spend/usdt', '/spend/usdt/trc20', '/compare', '/reviews', '/search', '/search?q=fees'];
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
  const audit = await runAudit({ base: BASE, siteTypes: ['Organization', 'WebSite'], noindexPaths: ['/sign-in', '/unsubscribe', '/search'], mustDisallow: ['/admin', '/staff', '/api/'],
    rulesFor: (p) => (p === '/' ? {} : { requireTypes: ['BreadcrumbList'] }), fetcher: (p) => get(p) });
  for (const p of audit.problems) console.log(`FAIL seo ${p.where}  ${p.message}`);
  failed += audit.problems.length;
  ok('the audit read the sitemap pages', audit.pages >= 16, `${audit.pages} pages`);

  // ---------------------------------------------------------------- 3. the quality gate on the wire
  const map = (await get('/sitemaps/pages.xml')).body;
  const gated = await get('/spend/usdt/trc20'), below = await get('/spend/usdt');
  ok('a gated page is indexable and self-canonical', !/noindex/.test(gated.body) && gated.body.includes(`<link rel="canonical" href="${BASE}/spend/usdt/trc20"`));
  ok('a gated page shows its facts and FAQ JSON-LD', gated.body.includes('test value trc20 8') && gated.body.includes('FAQPage'));
  ok('a gated page is in the sitemap', map.includes(`${BASE}/spend/usdt/trc20</loc>`));
  ok('a page below the gate answers 200 with noindex and no canonical', below.status === 200 && /<meta name="robots" content="noindex, follow"/.test(below.body) && !below.body.includes('rel="canonical"'));
  ok('a page below the gate is not in the sitemap', !map.includes(`${BASE}/spend/usdt</loc>`));
  ok('no gated page links to a page below the gate', !/href="\/spend\/usdt"/.test(gated.body.split('aria-label="Related pages"')[1] ?? ''));
  // the grid (REQ-071): a use-case variant of a gated page is indexed and listed; categories and places wait for evidence or review
  { const idx = (await get('/sitemap.xml')).body, f1 = (await get('/sitemaps/spend-1.xml')).body;
    ok('/sitemap.xml is an index with the pages file and the grid files', idx.includes('<sitemapindex') && idx.includes('/sitemaps/pages.xml') && idx.includes('/sitemaps/spend-1.xml'));
    const use = await get('/spend/usdt/trc20/for/travel'), cat = await get('/spend/usdt/trc20/at/groceries'), place = await get('/spend/usdt/trc20/in/canada'), coin = await get('/spend/usdt/for/travel');
    ok('a use-case variant of a gated page is indexable and in the grid sitemap', use.status === 200 && !/noindex/.test(use.body) && use.body.includes('Travel with the card') && f1.includes(`${BASE}/spend/usdt/trc20/for/travel</loc>`));
    ok('a category variant is served noindex and left out of the sitemap until there is evidence', cat.status === 200 && /<meta name="robots" content="noindex, follow"/.test(cat.body) && cat.body.includes('Paying for groceries') && !f1.includes('/at/groceries'));
    ok('a country variant says the card is offered worldwide, is indexable and is in the grid sitemap', place.status === 200 && !/noindex/.test(place.body) && place.body.includes('offered worldwide') && f1.includes('/spend/usdt/trc20/in/canada</loc>'));
    const city = await get('/spend/usdt/trc20/in/canada-ontario-toronto');
    ok('a city variant is served noindex and left out of the sitemap', city.status === 200 && /<meta name="robots" content="noindex, follow"/.test(city.body) && !f1.includes('/in/canada-ontario-toronto'));
    ok('a variant of a page below the gate is noindex', coin.status === 200 && /<meta name="robots" content="noindex, follow"/.test(coin.body));
    ok('a wrong order, an unknown category or an unknown place answers 404', (await get('/spend/usdt/trc20/in/canada/for/travel')).status === 404 && (await get('/spend/usdt/trc20/at/nope')).status === 404 && (await get('/spend/usdt/trc20/in/atlantis')).status === 404);
    { const nb = await get('/in/canada-alberta-acadia'), pm = await get('/sitemaps/places.xml'), cut = await get('/in/canada-alberta-alberta-park-industrial'); ok('a Canadian neighbourhood with a census population is indexable and listed, one outside the grid is redirected to its province and not listed', nb.status === 200 && !/noindex/.test(nb.body) && pm.body.includes('/in/canada-alberta-acadia</loc>') && cut.status === 308 && new URL(cut.headers.get('location') ?? '', BASE).pathname === '/in/canada-alberta' && !pm.body.includes('/in/canada-alberta-alberta-park-industrial</loc>')); }
    ok('a country hub answers and is indexable, a city hub is not', (await get('/in/canada')).status === 200 && !/noindex/.test((await get('/in/canada')).body) && /noindex/.test((await get('/in/canada-ontario-toronto')).body)); }
  ok('programmatic pages are cacheable at the edge', (gated.headers.get('cache-control') ?? '').includes('s-maxage=86400'));

  // ---------------------------------------------------------------- 4. the public site (REQ-073, REQ-082)
  { const text = async (p) => (await get(p)).body, list = map.match(/<loc>[^<]+/g).map((l) => l.slice(5 + BASE.length) || '/');
    // every page of the sitemap is three clicks from the home page at most (one page of each big family is opened, not all of them)
    { const depth = new Map([['/', 0]]), opened = new Set(); let now = ['/'];
      for (let n = 0; n < 3; n++) { const next = [];
        for (const p of now) { const fam = /^\/(in|crypto|spend|guides|compare\/networks|crypto-list)\/./.exec(p)?.[1]; if (fam && fam !== 'crypto-list') { if (opened.has(fam)) continue; opened.add(fam); }
          for (const m of (await text(p)).matchAll(/<a\b[^>]*href="(\/[^"#?]*)/g)) { const h = m[1].replace(/\/$/, '') || '/'; if (!depth.has(h) && !/^\/(go|api|account)\//.test(h)) { depth.set(h, n + 1); next.push(h); } } }
        now = next; }
      const lost = list.filter((p) => !depth.has(p)); ok('every page of the sitemap is within three clicks of the home page', list.length > 40 && lost.length === 0, `${list.length} pages, not reached: ${lost.slice(0, 8).join(' ')}`); }
    const home = await text('/'), fees = await text('/fees');
    ok('the live fee, the tiers, a sign-in link and the status page are on the home page', home.includes('4%') && ['Piglet', 'Truffle', 'Vault'].every((t) => home.includes(t)) && home.includes('href="/account/sign-in"') && home.includes('href="/status"'));
    ok('the fees page shows the fee, a worked sum and the tier prices from the database', ['4%', '$1,041.67', '$99 a year', '$799 once', 'No FX fees'].every((t) => fees.includes(t)) && !fees.includes('being confirmed'));
    for (const p of ['/tiers', '/vault', '/concierge', '/refer', '/guides', '/crypto', '/in', '/crypto/bitcoin', '/crypto/shiba-inu']) { const r = await get(p); ok(`${p} answers 200, one h1, indexable`, r.status === 200 && (r.body.match(/<h1[\s>]/g) ?? []).length === 1 && !/content="noindex/.test(r.body) && list.concat(['/crypto/bitcoin', '/crypto/shiba-inu']).includes(p)); }
    // places without the card: no promise, no index, no list, whatever the shape of the address
    const places = (await get('/sitemaps/places.xml')).body, countriesPage = await text('/in');
    for (const p of ['/in/cuba', '/in/iran', '/in/north-korea', '/in/syria', '/in/ukraine-crimea', '/in/ukraine-donetsk', '/in/ukraine-luhansk', '/crypto/bitcoin/in/iran', '/spend/usdt/trc20/in/cuba', '/compare/networks/usdt/erc20-vs-trc20/in/syria']) { const r = await get(p), s = p.split('/').pop();
      ok(`${p} says the card is not offered there and stays out of search`, r.status === 200 && r.body.includes('data-testid="not-offered"') && /content="noindex/.test(r.body) && !r.body.includes('rel="canonical"') && !/offered worldwide, and that includes/.test(r.body) && !places.includes(`/in/${s}</loc>`) && !countriesPage.includes(`href="/in/${s}"`), `${r.status}`); }
    ok('no grid sitemap lists a place without the card, and Ukraine names its exceptions', !/\/in\/(cuba|iran|north-korea|syria)</.test((await get('/sitemaps/spend-1.xml')).body) && /except Crimea/.test(await text('/in/ukraine')));
    ok('uninhabited places have no page in the lists', !places.includes('/in/antarctica<') && !countriesPage.includes('href="/in/antarctica"'));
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
    await p.evaluate(() => scrollTo(0, document.body.scrollHeight)); await p.waitForTimeout(400);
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

  // no SEO text runs off the side of the screen (kit almash-seo-overflow, owner Dec 6): the sitemap pages at 375 and 1440, kit board included
  // (async: the server's output pipe must keep draining while the check runs, or the server blocks on a full pipe)
  { const r = await new Promise((done) => { let out = ''; const c = spawn('node', ['node_modules/@almash/kit/bin/seo-overflow.mjs', '--per-shape', '2', '--max-pages', '40', '--max-files', '4', '--scope', '.page'], { cwd: ROOT, env: { ...process.env, BASE_URL: BASE } }); c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; }); c.on('close', (status) => done({ status, out })); });
    if (r.status !== 0) console.log(r.out.split('\n').slice(-25).join('\n'));
    ok('no SEO page runs off the side of the screen (almash-seo-overflow prints 0 problems)', r.status === 0); }
  { const o = await new Promise((res) => { let out = ''; const c = spawn('node', ['node_modules/@almash/kit/bin/float-overlap.mjs', '--wait', '4'], { cwd: ROOT, env: { ...process.env, BASE_URL: BASE } }); c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; }); c.on('close', (code) => res({ code, out })); });
    ok('floating parts never overlap: game popup, chat, help (almash-float-overlap, REQ-087)', o.code === 0, o.out.slice(0, 2500)); }
  { const o = await new Promise((res) => { let out = ''; const c = spawn('node', ['node_modules/@almash/kit/bin/page-width.mjs', '--max', '40'], { cwd: ROOT, env: { ...process.env, BASE_URL: BASE } }); c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; }); c.on('close', (code) => res({ code, out })); });
    ok('no page scrolls sideways at 375 or 1440 (almash-page-width, REQ-089)', o.code === 0, o.out.slice(0, 2500)); }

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
  for (const p of ['/account/cards', '/account/topup', '/account/rewards']) { const r = await get(p); ok(`${p} answers a real 307 to sign-in for a stranger`, r.status === 307 && (r.headers.get('location') ?? '').includes('/account/sign-in'), String(r.status)); }
  for (const p of ['/status', '/transparency']) { const r = await get(p); ok(`${p} is public and answers 200`, r.status === 200 && (r.body.match(/<h1[\s>]/g) ?? []).length === 1, String(r.status)); }
  ok('a missing card page answers a real 404', (await get('/spend/no-such-coin')).status === 404);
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
  ok('accepting the terms makes the first virtual card, waiting for the issuer', sql(`select count(*) from pb.card c join pb.cardholder h on h.id = c.cardholder_id where h.email = 'amy@example.test' and c.kind = 'virtual'`) === '1');
  await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
  acct = await get('/account');
  const amy4 = /•••• (\d{4})/.exec(acct.body)?.[1];
  ok('the cardholder sees a masked card and the balance', !!amy4 && acct.body.includes('Available') && acct.body.includes('data-testid="balance"'), acct.body.slice(0, 200));
  // the anti-phishing footer names the CVV and the PIN in words; no field or value of them may be on the page
  ok('no full card number or security code reaches the browser', !/\d{4}[ -]?\d{4}[ -]?\d{4}[ -]?\d{4}/.test(acct.body) && !/name="cvv"|"cvv"\s*:|"pin"\s*:/i.test(acct.body));
  await submit('/account', acct.body, (x) => x.includes('value="card_freeze"'), {});
  ok('freezing the card shows at once', (await get('/account/cards')).body.includes('Unfreeze'));
  ok('the freeze is sent to the issuer', sql(`select count(*) from pb.issuer_cmd where op = 'freeze'`) !== '0');
  await submit('/account', acct.body, (x) => x.includes('id="sup"'), { body: 'Smoke: my top-up has not arrived.' });
  const amyJar = jar.get('pb_acct_dev');
  await signInAs('ben@example.test');
  acct = await get('/account');
  await submit('/account', acct.body, (x) => x.includes('I accept the terms'), {});
  await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
  acct = await get('/account');
  ok('a second cardholder sees only their own data', !acct.body.includes('amy@example.test') && !acct.body.includes('Smoke: my top-up') && acct.body.includes('ben@example.test') && /•••• \d{4}/.test(acct.body));
  // a top-up through the real funding path (test provider): the 4% fee on its own line, the rest on the card
  const benId = sql(`select id from pb.cardholder where email = 'ben@example.test'`);
  sql(`select app.fund_address_put('${benId}', 'usdt-trc20', 'TESTSMOKEADDRESS000000000000000001', 'fake');
       select app.fund_deposit_seen('{"asset": "usdt-trc20", "address": "TESTSMOKEADDRESS000000000000000001", "tx_hash": "smokehash0000001", "amount": "100", "confirmations": 30, "screening": "clear", "live_rate": "1", "provider": "fake"}')`);
  acct = await get('/account');
  ok('a credited top-up shows on the card, after the 4% fee', acct.body.includes('$96.00'), acct.body.match(/money--big[^<]*<\/span>|\$[0-9,.]+/)?.[0] ?? '');
  const topup = await get('/account/topup');
  ok('the top-up page names the one fee and lists the deposit with its fee', topup.status === 200 && topup.body.includes('One fee: 4%') && topup.body.includes('$96.00 (fee $4.00)'), String(topup.status));
  ok('the credit is queued as a branded email and a portal update', sql(`select count(*) from pb.card_mail where code = 'fund_credited'`) === '1' && sql(`select count(*) from pb.holder_notice where code = 'fund_credited'`) === '1');
  await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
  ok('the card email goes out in the brand theme', sql(`select count(*) from pb.notification_outbox where code = 'fund_credited' and to_address = 'ben@example.test' and html like '%Piggy</span>Bank%'`) === '1');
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
  const dep = (id, amount, from) => signed('/api/webhooks/issuer', { eventId: `evt_dep_${id}`, type: 'deposit.seen', depositId: `dep_${id}`, cardholderId: benRef, asset: 'usdt-trc20', address: depAddr, txHash: `smokedephash${id}`, amount, confirmations: 30, from, screening: 'clear', at: new Date().toISOString() });
  w = await dep('flag1', '25', 'TESTFLAGMIXER00000000000000000001');
  ok('a deposit from a flagged wallet is held by our second-layer check, with a case', w.status === 200 && sql(`select status from pb.fund_deposit where tx_hash = 'smokedephashflag1'`) === 'held' && sql(`select count(*) from pb.card_case where cardholder_id = '${benId}' and type = 'funds_review'`) === '1');
  w = await dep('ok1', '50', 'TCLEANSENDER000000000000000000001');
  ok('a clean deposit at the issuer address is credited after the fee', sql(`select status || ':' || net_cents from pb.fund_deposit where tx_hash = 'smokedephashok1'`) === 'credited:4800');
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
  ok('a cross-site upload is refused', (await get('/account/evidence', { method: 'POST', body: new FormData(), headers: { origin: 'https://evil.example.test' } })).status === 403);
  // R6: the physical card order form: the address is sealed before it reaches the database
  let phys = await get('/account/cards/physical');
  ok('the physical card order form renders', phys.status === 200 && phys.body.includes('Where should we send it?'), String(phys.status));
  await submit('/account/cards/physical', phys.body, (x) => x.includes('name="line1"'), { name: 'Test Person', line1: '1 Example Street', city: 'Exampletown', region: 'ON', postal: 'A1A 1A1', country: 'CA' });
  ok('a physical card is ordered with a sealed address', sql(`select count(*) from pb.card_shipment s join pb.card k on k.id = s.card_id where k.cardholder_id = '${benId}' and s.address_enc like 'v1.%' and s.address_enc not like '%Example%'`) === '1');
  await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
  ok('the issuer got the physical card with the opened address (the card is issued)', sql(`select count(*) from pb.card where cardholder_id = '${benId}' and kind = 'physical' and issuer_card_id is not null`) === '1');
  ok('the order email and the team alert are queued', sql(`select count(*) from pb.card_mail where code = 'physical_order'`) === '1' && sql(`select count(*) from pb.todo where title like 'Physical card to send%'`) === '1');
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
  ok('the link changes the address and ends every session', (x.headers.get('location') ?? '').includes('email=changed') && sql(`select count(*) from pb.cardholder where email in ('ben@example.test')`) === '0' && ((await get('/account')).headers.get('location') ?? '').includes('/account/sign-in'));
  ok('the link works once', ((await get(elink)).headers.get('location') ?? '').includes('email=bad'));
  await signInAs('ben2@example.test');
  ok('after the change the same card is on the account', !!ben4 && (await get('/account')).body.includes(`•••• ${ben4}`));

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
  ok('the cardholder sees the discount, the tax and the exact amount', cg.body.includes('Discount SMOKE10') && cg.body.includes('Test tax 10%') && /99\.00\d{4} USDT/.test(cg.body));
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
  ok('a new review is not public, and the empty page stays out of search', x.body.includes('No reviews yet') && /<meta name="robots" content="noindex/.test(x.body) && !x.body.includes('Smoke review') && sql(`select status from pb.review`) === 'pending');
  ok('no review ships with the site', sql(`select count(*) from pb.review`) === '1');
  // ---------------------------------------------------------------- 4f. website chat, AI replies (test model), search, push
  ok('the chat button is on the public pages', (await get('/')).body.includes('Chat with us'));
  x = await post('/api/chat', { body: 'Hello from the smoke run', path: '/fees' });
  let chat = JSON.parse(x.body);
  ok('a chat message is stored and, with AI off, a person is asked', x.status === 200 && chat.messages.length === 2 && chat.messages[1].sender === 'system' && jar.has('pb_chat') && sql(`select count(*) from pb.todo where source = 'chat' and done_at is null`) === '1');
  ok('a chat post from another site is refused', (await post('/api/chat', { body: 'x' }, { headers: { origin: 'https://evil.example.test' } })).status === 403);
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
  ok('searches are counted by their words', sql(`select n from pb.search_query where q = 'fees'`) === '2');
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
  page = await get('/sign-in/second-factor?next=/staff');
  const enrol = await submit('/sign-in/second-factor?next=/staff', page.body, () => true, {});
  const secret = /<p class="mono">([A-Z2-7 ]{20,})<\/p>/.exec(enrol.body)?.[1]?.replace(/ /g, '');
  ok('enrolment shows the authenticator key', !!secret);
  await submit('/sign-in/second-factor?next=/staff', enrol.body, (f) => f.includes('name="code"'), { code: '000000' });
  ok('a wrong code does not open the portal', (await get('/staff')).status === 307 && sql(`select count(*) from pb.audit_log where action = 'second_factor_failed'`) === '1');
  r = await submit('/sign-in/second-factor?next=/staff', enrol.body, (f) => f.includes('name="code"'), { code: codeAt(secret) });
  ok('the right code shows ten recovery codes once', (r.body.match(/<li>[a-z0-9]{5}-[a-z0-9]{5}<\/li>/g) ?? []).length === 10, String(r.status));
  // the academy is closed until the staff agreement is signed: the page sends the person to sign first
  r = await get('/staff/academy');
  ok('the academy waits for the staff agreement', r.status === 307 && (r.headers.get('location') ?? '').includes('/staff/agreement'), String(r.status));
  page = await get('/staff/agreement');
  ok('the agreement page shows the clauses', page.status === 200 && page.body.includes('Keep PiggyBank information private') && page.body.includes('No competing work'), String(page.status));
  sql(`insert into pb.staff_agreement (staff_id, version, engagement, typed_name) select id, app._setting_text('staff_agreement_version'), engagement, name from pb.staff on conflict do nothing`);
  const PORTAL = ['/staff', '/staff/cases', '/staff/disputes', '/admin/cards', '/admin/cards?view=approvals', '/admin/cards?view=referrals', '/admin/cards?view=redemptions', '/admin/cards?view=rules', '/admin/cards?view=leaderboard', '/admin/cards?view=broadcasts', '/admin/cards?view=shipments', '/admin/cards/simulator', '/admin/social', '/admin/social?view=plan', '/admin/social?view=new', '/admin/social?view=channels', '/admin/social?view=report', '/admin/social?view=paid', '/staff/social', '/staff/social?view=plan', '/staff/shipments', '/admin/status', '/staff/notifications', '/admin/accounting', '/admin/accounting?view=journal', '/admin/agreements', '/staff/leads', '/staff/inbox', '/staff/inbox/555010077', '/staff/visitors', '/staff/cardholders', '/staff/chat', '/staff/reviews', '/staff/search', '/staff/search?q=amy', '/staff/todos', '/staff/alerts', '/staff/activity',
    '/admin', '/admin/settings', '/admin/seo', '/admin/emails', '/admin/concierge', '/admin/money', '/admin/referrals', '/admin/campaigns', '/admin/usage', '/admin/careers', '/admin/games', '/admin/health', '/admin/self-healing', '/admin/audit', '/admin/staff', '/staff/guide', '/staff/academy', '/admin/academy', '/admin/deck'];
  for (const p of PORTAL) { const x = await get(p); ok(`super admin opens ${p}`, x.status === 200 && /<h1/.test(x.body) && /noindex/.test(x.headers.get('x-robots-tag') ?? ''), String(x.status)); }
  { const w = await widgetsFit(); ok("What's new and Report a bug fit a 360 px phone for the super admin (kit portal-widgets-width)", w.code === 0, w.o.slice(0, 2500)); }
  // site errors (migration 0042): a crash beacon is kept with no address or number in it, a path that is not a site path is dropped
  const beacon = (b) => fetch(`${BASE}/api/track`, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': UA }, body: JSON.stringify(b) });
  await beacon({ kind: 'client_error', path: '/fees', message: 'TypeError: x is undefined for kim@example.test +1 555 0100 12', filename: `${BASE}/_next/static/a.js` });
  await beacon({ kind: 'client_error', path: 'https://x.example.test/y', message: 'TypeError: y is undefined' });
  ok('a browser crash is kept with the address and number masked', sql(`select count(*) from pb.site_error where path = '/fees' and kind = 'crash' and message like '%[email]%' and message like '%[number]%' and message not like '%example.test%'`) === '1');
  ok('a crash from a path that is not a site path is dropped', sql(`select count(*) from pb.site_error where path like 'http%'`) === '0');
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
  ok('the approval queue shows each channel preview with its count and disclaimers', soc.status === 200 && soc.body.includes('characters') && soc.body.includes('Approve this text'));
  const vX = sql(`select v.id from pb.social_variant v join pb.social_post p on p.id = v.post_id join app.social_plan_post s on s.variant_id = v.id where v.channel_id = 'x' and p.format = 'text' and not v.second_needed and v.lint -> 'errors' = '[]'::jsonb and v.status = 'review' order by v.scheduled_at limit 1`);
  soc = await get(`/admin/social?view=queue&id=${vX}`);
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
  ok('a post with its file missing says so and offers the upload', soc.body.includes('No file yet') && soc.body.includes('Add the image before approving') && soc.body.includes('name="file"'));
  ok('the post link carries the tag of its post', sql(`select final_text like '%utm_source=x&utm_medium=social&utm_campaign=%&utm_content=' || left(id::text, 8) || '%' from pb.social_variant where id = '${mv}'`) === 't');
  const mup = (bytes, name, type) => { const fd = new FormData(); fd.set('id', mpost.post); fd.set('file', new Blob([bytes], { type }), name); return get('/staff/social/media', { method: 'POST', body: fd, headers: { origin: BASE } }); };
  let ur = await mup(Buffer.from('<?php echo 1; ?> not an image'), 'evil.png', 'image/png');
  ok('a file that is not an image is refused whatever its name says', ur.status === 400 && /JPEG or PNG image, or an MP4/.test(ur.body), ur.body.slice(0, 120));
  ur = await mup(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(9 * 1048576)]), 'big.png', 'image/png');
  ok('an image over the size cap is refused', ur.status === 400 && /larger than 8 MB/.test(ur.body), ur.body.slice(0, 120));
  ok('nothing was stored or attached by the refusals', sql(`select count(*) from pb.social_post where id = '${mpost.post}' and media_key is not null`) === '0');
  const aprv = await get(`/admin/social?view=queue&id=${mv}`);
  await submit(`/admin/social?view=queue&id=${mv}`, aprv.body, (x) => x.includes('value="social_decide"') && x.includes('value="approve"'), {});
  ok('a post with no file cannot be approved', sql(`select count(*) from pb.social_approval where variant_id = '${mv}'`) === '0');
  ur = await mup(pngBytes, 'card.png', 'image/png');
  ok('a real image is accepted', ur.status === 200 && /Image added/.test(ur.body), ur.body.slice(0, 120));
  const mkey = sql(`select media_key from pb.social_post where id = '${mpost.post}'`);
  ok('it sits under a key the server built, with its type and size recorded', /^social\/[0-9]{4}\/[0-9]{2}\/[0-9a-f-]{36}\.png$/.test(mkey) && sql(`select media_type || ':' || media_bytes from pb.social_post where id = '${mpost.post}'`) === `image:${pngBytes.length}`);
  const prev = await get(`/staff/social/media/${mpost.post}`);
  ok('the team can open it, and only the team', prev.status === 200 && /image\/png/.test(prev.headers.get('content-type') ?? '') && (await fetch(`${BASE}/staff/social/media/${mpost.post}`, { redirect: 'manual' })).status !== 200);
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
  ok('a video post with no video stays blocked with a message', sql(`select lint -> 'errors' -> 0 ->> 'msg' from pb.social_variant where post_id = '${vpost.post}'`) === 'Add the video before approving. A video post does not go out without its file.');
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
  soc = await get('/admin/social?view=inbox');
  ok('the inbox shows the waiting messages with the time to reply', soc.status === 200 && soc.body.includes('Why is my balance wrong?') && /Reply by[\s\S]{0,160}min left/.test(soc.body) && !soc.body.includes('How much does the card cost?'));
  soc = await get('/admin/social?view=inbox&status=auto');
  ok('and the AI answers, labelled', soc.body.includes('AI reply from PiggyBank:') && soc.body.includes('How much does the card cost?'));
  ok('the staff portal has the same inbox', (await get('/staff/social?view=inbox')).status === 200);
  soc = await get('/admin/social?view=inbox');
  await submit('/admin/social?view=inbox', soc.body, (x) => x.includes('value="social_inbox_reply"'), { body: 'Sorry about that. Message the bot with /support and a person will look at your account.' });
  await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
  ok('a staff reply is sent under the person, not the AI', sql(`select count(*) from pb.social_inbox where status = 'replied' and not reply_auto and reply_by is not null and reply_text like 'Sorry about that%'`) === '1');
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
  // R3 in the portal: push after a staff reply, chat reply, review moderation, staff search, campaign, promo code, partner
  await tk();
  ok('the staff reply woke the cardholder device with a push that carries no text', sql(`select n.status || ':' || n.topic from pb.push_notice n join pb.push_subscription s on s.id = n.subscription_id where s.endpoint = '${EP}'`) === 'sent:support');
  x = await post('/api/push/pull', { endpoint: EP });
  ok('the service worker pulls the text once, with its endpoint as the key', JSON.parse(x.body).notices[0]?.title === 'PiggyBank support replied' && JSON.parse((await post('/api/push/pull', { endpoint: EP })).body).notices.length === 0);
  const chatId = sql(`select c.id from pb.chat c join pb.chat_message m on m.chat_id = c.id where m.body = 'Hello from the smoke run'`);
  ok('staff search finds a cardholder by email', (await get('/staff/search?q=amy%40example')).body.includes(`/staff/cardholders/${amyId}`));
  page = await get(`/staff/chat/${chatId}`);
  ok('the staff chat page shows the visitor message', page.body.includes('Hello from the smoke run'));
  await submit(`/staff/chat/${chatId}`, page.body, (f) => f.includes('value="chat_reply"'), { body: 'Hello. A person here. How can we help?' });
  chat = JSON.parse((await get('/api/chat')).body);
  ok('the staff reply appears in the visitor chat and closes the to-do', chat.messages.at(-1).sender === 'staff' && chat.messages.at(-1).body.includes('A person here') && sql(`select count(*) from pb.todo where dedupe = 'chat:${chatId}' and done_at is null`) === '0');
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
  page = await get('/admin/money');
  ok('the money page lists the rule, the code and the invoice', page.body.includes('Test tax') && page.body.includes('SMOKE10') && page.body.includes(inv[1]));
  await submit('/admin/money', page.body, (f) => f.includes('value="promo_save"') && f.includes('name="code"'), { code: 'form20', 'n:pct': '20', max_uses: '', expires_at: '', business_id: '' });
  ok('an Admin adds a promo code through the form', sql(`select pct::numeric(5,2) from pb.promo_code where code = 'FORM20'`) === '20.00');
  page = await get('/admin/referrals');
  x = await submit('/admin/referrals', page.body, (f) => f.includes('name="rate_pct"') && f.includes('name="code"'), { name: 'Form Partner', code: 'formp1', email: '', rate_pct: '5' });
  ok('adding a partner shows their private page link once and stores only a hash', /\/partners\/formp1\/[A-Za-z0-9_-]{20,}/.test(x.body) && sql(`select key_hash ~ '^[0-9a-f]{64}$' from pb.referral_partner where code = 'formp1'`) === 't', x.body.slice(0, 200));
  page = await get('/admin/campaigns');
  ok('the campaigns page counts who agreed to news', page.body.includes('1 people agreed to news'));
  await submit('/admin/campaigns', page.body, (f) => f.includes('value="campaign_save"'), { name: 'Smoke news', subject: 'Smoke news from PiggyBank', heading: 'Something new', body: 'A first paragraph for the smoke run.\n\nA second one.', button_label: 'See the fees', button_path: '/fees', promo_code: 'SMOKE10', audience: 'all' });
  page = await get('/admin/campaigns');
  await submit('/admin/campaigns', page.body, (f) => f.includes('value="sending"'), {});
  await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
  await get('/api/tick?all=1', { method: 'POST', headers: { 'x-tick-secret': TICK_SECRET } });
  ok('the campaign goes once, only to who agreed, in the brand theme with an unsubscribe link and the code', sql(`select count(*) || ':' || bool_and(html like '%Piggy</span>Bank%' and html like '%Unsubscribe%' and html like '%SMOKE10%' and html like '%/fees%') || ':' || min(to_address) || ':' || min(status) from pb.notification_outbox where code = 'marketing_campaign'`) === '1:true:news@example.test:sent'
    && sql(`select status from pb.campaign where name = 'Smoke news'`) === 'sent');
  ok('usage is metered', sql(`select string_agg(meter, ',' order by meter) from pb.usage_day where units > 0`) === 'ai,campaign,chat,email,push' && (await get('/admin/usage')).body.includes('AI replies today'));

  // screenshots at 375 and 1440 of the new card, rewards, social and broadcast screens (CI only: SCREENS=1 with the PR label full or e2e)
  if (process.env.SCREENS === '1') {
    const { chromium } = createRequire(`${process.env.PW_DIR ?? '/tmp/pw'}/x.js`)('playwright');
    const browser = await chromium.launch(process.env.PB_CHROMIUM ? { executablePath: process.env.PB_CHROMIUM } : {});
    const AXE_SRC = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
    const outDir = `${ROOT}screens`; mkdirSync(outDir, { recursive: true });
    const staffCookies = [...jar].filter(([k]) => k !== 'pb_acct_dev').map(([name, value]) => ({ name, value, url: BASE }));
    const SHOTS = [['card', '/account/cards', 'acct'], ['rewards', '/account/rewards', 'acct'], ['rewards-admin', '/admin/cards?view=redemptions', 'staff'], ['broadcast', '/admin/cards?view=broadcasts', 'staff'],
      ['social-queue', '/admin/social?view=queue', 'staff'], ['social-new', '/admin/social?view=new', 'staff'], ['social-channels', '/admin/social?view=channels', 'staff'], ['social-inbox', '/admin/social?view=inbox', 'staff'],
      ['social-results', '/admin/social?view=report', 'staff'], ['social-staff-portal', '/staff/social?view=queue', 'staff'],
      ['public-home', '/', 'public'], ['public-fees', '/fees', 'public'], ['public-how', '/how-it-works', 'public'], ['public-faq', '/faq', 'public'], ['public-contact', '/contact', 'public'], ['public-sign-in', '/account/sign-in', 'public'],
      ['staff-unanswered', '/staff/unanswered', 'staff'], ['staff-live-now', '/staff/live-now', 'staff'], ['staff-bug-reports', '/staff/bug-reports', 'staff'], ['admin-kpis', '/admin/kpis', 'staff'], ['admin-reports', '/admin/reports', 'staff']];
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
  // PB_SMOKE_HOLD=<file>: write the signed-in sessions there and keep the seeded server up for a person or a browser, until the file is removed
  if (process.env.PB_SMOKE_HOLD) {
    writeFileSync(process.env.PB_SMOKE_HOLD, JSON.stringify({ base: BASE, db: DB_ADMIN, tickSecret: TICK_SECRET, cardholder: amyNow, cardholderWithMoney: benJar, business: bizJar, staff: Object.fromEntries([...jar].filter(([k]) => k !== 'pb_acct_dev')) }, null, 1));
    console.log(`holding on ${BASE}; remove ${process.env.PB_SMOKE_HOLD} to go on (${passed} passed, ${failed} failed so far)`);
    while (existsSync(process.env.PB_SMOKE_HOLD)) await new Promise((r) => setTimeout(r, 1000));
  }
  // view as: an Admin sees the cardholder's pages read only, with no card data, and the database refuses every write
  page = await get(`/staff/cardholders/${amyId}`);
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
  { const w = await widgetsFit(); ok("What's new and Report a bug fit a 360 px phone for a support role (kit portal-widgets-width)", w.code === 0, w.o.slice(0, 2500)); }
  sql(`update pb.staff set role = 'super_admin' where email = 'owner@example.test'`);
  sql(`update pb.staff set status = 'suspended' where email = 'owner@example.test'`);
  const out = await get('/staff');
  ok('a suspended person loses access on the next request', out.status === 307 && (out.headers.get('location') ?? '').includes('/sign-in'), String(out.status));
} catch (e) { failed++; console.log(`FAIL smoke stopped: ${e.stack ?? e}`); console.log(log.slice(-1500)); }

// Recorded, never gated: Lighthouse mobile scores against this same server (LIGHTHOUSE=1, tools in LH_DIR).
if (process.env.LIGHTHOUSE === '1') spawnSync('node', ['tests/lint/lighthouse.mjs'], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, BASE_URL: BASE } });
stop();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
