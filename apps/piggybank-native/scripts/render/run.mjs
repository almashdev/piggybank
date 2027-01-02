// Opens every screen of the app in a browser and looks for what a person would call broken. See README.md.
//   node run.mjs look|tap|crash|fold|touch|record|links|shots [--size=phone,se] [--only=Name] [--out=folder]
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import { createRequire } from 'node:module';
import { fixtures } from './fixtures.mjs';
const { chromium } = createRequire(path.join(import.meta.dirname, '../../../../'))('playwright');
const [mode = 'look', ...rest] = process.argv.slice(2), arg = (n, d) => rest.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const WORK = process.env.RENDER_DIR, S = process.env.PB_SESSIONS ? JSON.parse(fs.readFileSync(process.env.PB_SESSIONS)) : { base: '', staff: {} }, OUT = arg('out', path.join(WORK, 'shots')), only = arg('only', '');
// width, height, text size, and what the phone keeps for itself: top, right, bottom, left. duo: folded, open, open and turned,
// beside another app.
const SIZES = { se: [375, 667, 1, [20, 0, 0, 0]], phone: [393, 852, 1, [59, 0, 34, 0]], pro: [402, 874, 1, [62, 0, 34, 0]], max: [440, 956, 1, [62, 0, 34, 0]], large: [393, 852, 1.5, [59, 0, 34, 0]], side: [852, 393, 1, [0, 59, 21, 59]], sidese: [667, 375, 1, [0, 0, 0, 0]],
  duo: [466, 678, 1, [0, 84, 34, 0]], duoopen: [951, 669, 1, [0, 84, 34, 0]], duotall: [669, 951, 1, [82, 0, 34, 0]], duobeside: [469, 669, 1, [0, 0, 34, 0]], duolarge: [466, 678, 1.5, [0, 84, 34, 0]], duoopenlarge: [951, 669, 1.5, [0, 84, 34, 0]], duotalllarge: [669, 951, 1.5, [82, 0, 34, 0]],
  ipad: [1024, 1366, 1, [24, 0, 20, 0]], land: [1366, 1024, 1, [24, 0, 20, 0]], split: [678, 1024, 1, [24, 0, 20, 0]], slide: [507, 1366, 1, [24, 0, 20, 0]], ipadlarge: [1024, 1366, 1.5, [24, 0, 20, 0]], fold: [673, 841, 1, [30, 0, 24, 0]] };
const DUO = ['duo', 'duoopen', 'duotall', 'duobeside'];
// the sample build answers by itself: only that needs no server
if (!S.base && mode !== 'links') { console.error('PB_SESSIONS names the sample server, see README.md'); process.exit(2); }
const F = S.base ? await fixtures(S) : { id: {}, partner: {} }, id = F.id;

// the app's own files, and /api passed on to the sample server (one test address, so the rate limit is its own)
const TYPES = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png' }, DIST = path.join(WORK, 'dist');
const srv = http.createServer(async (q, r) => {
  const p = q.url.split('?')[0];
  if (p.startsWith('/api/')) {
    const body = await new Promise((ok) => { const b = []; q.on('data', (d) => b.push(d)); q.on('end', () => ok(Buffer.concat(b))); });
    const h = { 'content-type': q.headers['content-type'] ?? 'application/json', 'cf-connecting-ip': `192.0.2.${10 + Math.floor(Math.random() * 200)}` }; for (const k of ['authorization', 'x-pb-build', 'x-pb-visitor', 'x-pb-install', 'idempotency-key']) if (q.headers[k]) h[k] = q.headers[k];
    try { const a = await fetch(S.base + q.url, { method: q.method, headers: h, body: q.method === 'GET' ? undefined : body }); r.writeHead(a.status, { 'content-type': a.headers.get('content-type') ?? 'application/json' }); r.end(Buffer.from(await a.arrayBuffer())); } catch (e) { r.writeHead(502); r.end(String(e)); }
    return;
  }
  let f = path.join(DIST, path.normalize(p)); if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(DIST, 'index.html');
  r.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
});
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const BASE = `http://127.0.0.1:${srv.address().port}`;

// where each screen lives, who may see it, and what it is opened with
const P = { About: '/about', Careers: '/careers', CareersItem: `/careers/${id.job}`, Compare: '/compare', CompareItem: '/compare/prepaid-card-vs-piggybank', CompareItemRest: '/compare/networks/usdt/bep20-vs-trc20', Contact: '/contact', Crypto: '/crypto', CryptoItemRest: '/crypto/bitcoin', CryptoListItem: '/crypto-list/b', AlternativesItem: '/alternatives/prepaid-card', AlternativesItemRest: '/alternatives/prepaid-card/for/travel',
  Faq: '/faq', Fees: '/fees', Guide: '/guide', Home: '/', HowItWorks: '/how-it-works', In: '/in', InItem: '/in/canada', LegalItem: '/legal/privacy', NotFound: '/nothing-here', Play: '/play', Reviews: '/reviews', Search: '/search', SitePage: '/tiers', Spend: '/spend', SpendItem: '/spend/usdt', SpendItemItem: '/spend/usdt/bep20', SpendItemItemRest: '/spend/usdt/bep20/at/airlines', Status: '/status', TopUpItemItemFromItem: '/top-up/usdt/bep20/from/metamask', Transparency: '/transparency', Unsubscribe: '/unsubscribe' };
const params = { ...Object.fromEntries(Object.entries(P).map(([k, v]) => [k, { path: v }])), AccountCardsItemReveal: { id: id.card }, AccountConfirm: { t: 'A'.repeat(43) }, AccountInvoicesItem: { id: id.invoice }, AccountTransactionsItem: { id: id.tx }, UpdatesItem: { id: Number(id.update) },
  StaffCardholdersItem: { id: id.holder }, StaffChatItem: { id: id.chat }, StaffInboxItem: { chat: id.tg }, StaffLeadsItem: { id: id.lead }, StaffAcademyItem: { slug: F.lesson }, StaffBugReport: { id: id.bug }, InvestorRead: { slug: 'business-plan' }, PartnersItemItem: { code: F.partner.code, secret: F.partner.secret } };
const HOME = { card: ['/account', 'more'], team: ['/staff', 'more'], admin: ['/admin', 'overview'], investor: ['/investor', 'home'], explore: ['/', 'more'] };
const portalOf = (n) => (/^(Admin)/.test(n) ? 'admin' : /^Staff(?!SignIn)/.test(n) ? 'team' : /^Investor/.test(n) ? 'investor' : /^(Card$|Account|Settings|Support|Updates)/.test(n) ? 'card' : 'explore');
// screens that need another person's account: a business owner's, and the buyer of the sample invoice
const WHO = { AccountBusiness: 'biz', AccountInvoicesItem: 'amy', AccountConcierge: 'amy' };
const tok = { card: F.card, amy: F.amy, biz: F.biz, team: S.staff.pb_staff_dev, investor: F.investor };
const ROOTS = { card: ['card', 'activity', 'concierge', 'updates', 'more'], team: ['today', 'inbox', 'chat', 'leads', 'more'], admin: ['overview', 'cards', 'social', 'settings'], investor: ['home', 'documents', 'updates'], explore: ['home', 'crypto', 'learn', 'play', 'more'] };

const b = await chromium.launch({ args: ['--no-sandbox'] }).catch(() => chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }));
const problems = [];
async function open(size, portal, extra = {}) {
  const [w, h, scale, safe] = SIZES[size];
  const cx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(arg('dpr', '1')), hasTouch: true, reducedMotion: 'reduce', colorScheme: 'dark' });
  await cx.addInitScript(({ st, scale }) => { globalThis.__scale = scale; globalThis.__shared ??= []; navigator.share = async (x) => { globalThis.__shared.push(x); }; for (const [k, v] of Object.entries(st)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); }, { scale, st: { 'ss.piggybank.consent': 'no', ...(portal === 'card' ? { 'ss.piggybank.token': tok[extra.who ?? 'card'] } : {}), ...(portal === 'team' || portal === 'admin' ? { 'ss.piggybank.staff': tok.team } : {}), ...(portal === 'investor' ? { 'ss.piggybank.investor': tok.investor } : {}), ...(extra.store ?? {}) } });
  const g = await cx.newPage(); g.errs = [];
  g.on('pageerror', (e) => g.errs.push(`page error: ${e.message.slice(0, 160)}`));
  g.on('console', (m) => { if (m.type() === 'error' && /Warning|Error:|Uncaught|unique "key"|Cannot/.test(m.text())) g.errs.push(`console: ${m.text().slice(0, 160)}`); });
  await edges(g, safe);
  // nothing leaves this machine; an error the app would report is a finding here
  await g.route((u) => u.hostname !== '127.0.0.1' && /^http/.test(u.protocol), (r) => { if (/\/api\/track$/.test(r.request().url())) g.errs.push(`reported: ${(r.request().postData() ?? '').slice(0, 300)}`); if (arg('trace', '')) console.log('outside', r.request().url().slice(0, 160)); return r.abort(); });
  if (extra.route) await g.route('**/api/m/v1/**', extra.route);
  await g.goto(BASE); await g.waitForFunction(() => globalThis.__app?.nav.isReady(), null, { timeout: 20_000 }); await g.waitForTimeout(400);
  if (!extra.stay) await go(g, HOME[portal][0]);
  return g;
}
/** The parts of the window the phone keeps for itself, as the app reads them. */
async function edges(g, [top, right, bottom, left]) { g.cdp ??= await g.context().newCDPSession(g); await g.cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, right, bottom, left, topMax: top, rightMax: right, bottomMax: bottom, leftMax: left } }); g.safe = { top, right, bottom, left }; }
/** Folds, opens or turns the phone while the app runs. */
async function fold(g, size) { const [w, h, , safe] = SIZES[size]; await edges(g, safe); await g.setViewportSize({ width: w, height: h }); await g.waitForTimeout(450); }
const go = async (g, url) => { await g.evaluate((u) => globalThis.__tap(u), url); await g.waitForTimeout(500); };
const quiet = async (g, most = 6000) => { await g.waitForTimeout(250); await g.waitForFunction(() => !document.querySelector('[aria-label="Loading"]:not([aria-hidden=true] *)') , null, { timeout: most }).catch(() => {}); await g.waitForTimeout(250); };
// a tab is named by its portal and itself (shell.tsx)
const tabName = (g, t) => g.evaluate((t) => globalThis.__app.nav.getRootState().routes.find((r) => r.name === 'Main')?.state?.routeNames?.find((n) => n.endsWith(`:${t}`)) ?? t, t);
const page = async (g, portal, name, p = params[name]) => { await g.evaluate(({ tab, name, p, safe }) => { const a = globalThis.__app; a.open(tab, name, p ?? {}, a.frame(innerWidth, innerHeight, safe).two); }, { tab: await tabName(g, HOME[portal][1]), name, p, safe: g.safe }); await quiet(g); };
const tab = async (g, t) => { await g.evaluate((t) => globalThis.__app.nav.navigate('Main', { screen: t }), await tabName(g, t)); await quiet(g); };

// the layout check, run in the page: only what a person can see on the top screen counts
const layout = (g, tall) => g.evaluate(({ tall, safe }) => {
  const out = [], W = innerWidth, seen = (e) => { for (let x = e; x; x = x.parentElement) { const c = getComputedStyle(x); if (c.display === 'none' || c.visibility === 'hidden' || Number(c.opacity) < 0.05 || x.getAttribute('aria-hidden') === 'true') return false; } return true; };
  const say = (k, e, more = '') => out.push(`${k}: "${(e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 50)}"${more}`);
  const text = [...document.querySelectorAll('div[dir],span,h1,h2,h3')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && !e.closest('svg') && seen(e));
  const scrollsX = (e) => { for (let x = e.parentElement; x; x = x.parentElement) if (/(auto|scroll)/.test(getComputedStyle(x).overflowX) && x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflowY !== 'auto') return true; return false; };
  const box = [];
  for (const e of text) {
    const r = document.createRange(); r.selectNodeContents(e); const own = e.getBoundingClientRect(), clamped = Number(getComputedStyle(e).webkitLineClamp) > 0; const rects = [...r.getClientRects()].filter((x) => x.width > 1 && x.height > 1 && !(clamped && x.top > own.bottom - 4)); if (!rects.length) continue;
    const c = getComputedStyle(e), all = { l: Math.min(...rects.map((x) => x.left)), r: Math.max(...rects.map((x) => x.right)), t: Math.min(...rects.map((x) => x.top)), b: Math.max(...rects.map((x) => x.bottom)) };
    if ((all.r > W + 1 || all.l < -1) && !scrollsX(e) && c.overflow !== 'hidden') say('off the side', e, ` ${Math.round(all.l)}..${Math.round(all.r)} of ${W}`);
    if (!scrollsX(e) && (all.r > W - safe.right + 1 || all.l < safe.left - 1) && all.r <= W + 1) say('under the edge the phone keeps', e, ` ${Math.round(all.l)}..${Math.round(all.r)} of ${safe.left}..${W - safe.right}`);
    if (e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 0 && c.display !== 'inline' && !/ellipsis/.test(c.textOverflow) && c.overflowX !== 'visible') say('cut off', e);
    const opens = e.closest('[role=link],a');   // a shortened line is fine where a tap opens all of it
    const whole = text.some((x) => x !== e && x.textContent === e.textContent && x.scrollWidth <= x.clientWidth + 2);   // the bar cuts a long title that the page shows in full
    if (!opens && !whole && !e.dataset.fits && /ellipsis/.test(c.textOverflow) && e.scrollWidth > e.clientWidth + 2) say('shortened', e);
    if (!opens && !whole && c.webkitLineClamp !== 'none' && Number(c.webkitLineClamp) > 0 && e.scrollHeight > e.clientHeight + 4) say('shortened', e);
    // a word broken in two: the same word on two lines (an address longer than 24 letters has to break, and so does a link)
    if (c.display !== 'inline' && !e.textContent.startsWith('https://')) for (const n of e.childNodes) if (n.nodeType === 3) for (const m of n.textContent.matchAll(/(?<![A-Za-z0-9$.,'%])[A-Za-z0-9$.,'%]{2,24}(?![A-Za-z0-9$.,'%])/g)) { const q = document.createRange(); q.setStart(n, m.index); q.setEnd(n, m.index + m[0].length); const rr = [...q.getClientRects()].filter((x) => x.width > 1); if (rr.length > 1 && Math.abs(rr[0].top - rr[rr.length - 1].top) > 4) { if (/^[0-9a-f]{12,}$/.test(m[0])) continue; say('word broken', e, ` at "${m[0]}"`); break; } }
    // text cut by a box around it that hides what is outside
    for (let x = e.parentElement; x && x !== document.body; x = x.parentElement) { const s = getComputedStyle(x); if (/(auto|scroll)/.test(s.overflowY)) break; if (s.overflowY === 'hidden' || s.overflowX === 'hidden') { const v = x.getBoundingClientRect(); if (v.width > 0 && v.height > 0 && v.height < innerHeight * 0.8 && (all.b > v.bottom + 3 || all.t < v.top - 3 || all.r > v.right + 3)) say('cut by its box', e); break; } }
    // what is scrolled under a bar is not on the screen
    let side = { l: -1e6, r: 1e6 }; for (let x = e; x && x !== document.body; x = x.parentElement) if (/(auto|scroll|hidden)/.test(getComputedStyle(x).overflowX)) { const v = x.getBoundingClientRect(); side = { l: Math.max(side.l, v.left), r: Math.min(side.r, v.right) }; }
    let clip = { t: -1e6, b: 1e6 }; for (let x = e; x && x !== document.body; x = x.parentElement) if (/(auto|scroll|hidden)/.test(getComputedStyle(x).overflowY)) { const v = x.getBoundingClientRect(); clip = { t: Math.max(clip.t, v.top), b: Math.min(clip.b, v.bottom) }; }
    for (const x of rects) { const t = Math.max(clip.t, x.top + x.height * 0.15), b = Math.min(clip.b, x.bottom - x.height * 0.15); const l = Math.max(side.l, x.left), rr = Math.min(side.r, x.right); if (b - t > 2 && rr - l > 2) box.push({ e, l, r: rr, t, b }); }
  }
  const top = (o) => { const x = Math.min(W - 1, Math.max(0, (o.l + o.r) / 2)), y = (o.t + o.b) / 2; if (y < 0 || y > innerHeight) return tall; const at = document.elementFromPoint(x, y); return !!at && (at.contains(o.e) || o.e.contains(at)); };
  for (let i = 0; i < box.length; i++) for (let j = i + 1; j < box.length; j++) { const A = box[i], B = box[j]; if (A.e === B.e || A.e.contains(B.e) || B.e.contains(A.e)) continue; if (Math.min(A.r, B.r) - Math.max(A.l, B.l) > 3 && Math.min(A.b, B.b) - Math.max(A.t, B.t) > 2 && (top(A) || top(B)) && !!A.e.closest('[role=dialog]') === !!B.e.closest('[role=dialog]')) say('text over text', A.e, ` and "${B.e.textContent.trim().slice(0, 40)}"`); }
  for (const e of document.querySelectorAll('button,[role=button],[role=link],[role=tab],[role=radio],[role=checkbox]')) { const r = e.getBoundingClientRect(); if (r.width && r.height && r.top >= 0 && r.bottom <= innerHeight && seen(e) && !/, back$/.test(e.getAttribute('aria-label') ?? '') && e.tagName !== 'SPAN' && getComputedStyle(e).display !== 'inline' && (r.height < 39 || r.width < 39)) say('small tap target', e, ` ${Math.round(r.width)}x${Math.round(r.height)}`); if (seen(e) && r.width && !(e.textContent.trim() || e.getAttribute('aria-label'))) say('button with no name', e, ` ${Math.round(r.left)},${Math.round(r.top)}`); }
  for (const e of document.querySelectorAll('div')) { const r = e.getBoundingClientRect(); if (r.width > W + 2 && seen(e) && !scrollsX(e) && getComputedStyle(e).position !== 'absolute') { out.push(`wider than the screen: ${Math.round(r.width)}`); break; } }
  return [...new Set(out)];
}, { tall, safe: g.safe });
/** Makes the window as tall as the page, so one picture shows all of it. */
async function tall(g, size) {
  const [w, h] = SIZES[size];
  const need = await g.evaluate(() => { let m = 0; for (const e of document.querySelectorAll('div')) { const c = getComputedStyle(e); if (/(auto|scroll)/.test(c.overflowY) && e.checkVisibility() && !e.closest('[aria-hidden=true]')) m = Math.max(m, e.scrollHeight - e.clientHeight); } return m; });
  await g.setViewportSize({ width: w, height: Math.min(h + need + 20, 6000) }); await g.waitForTimeout(350);
}
const names = async () => { const g = await open('phone', 'explore', { stay: true }); const n = await g.evaluate(() => globalThis.__app.names()); await g.context().close(); return n; };
const NAMES = (await names()).filter((n) => !only || only.split(',').includes(n));
const note = (where, list) => { for (const x of [...new Set(list)]) { problems.push(`${where}  ${x}`); console.log(`  ${where}  ${x}`); } };

/** Every screen of every portal at one size, a few portals at a time. */
async function every(size, each, extra = {}) {
  await Promise.all(Object.keys(HOME).map(async (portal) => {
    const list = NAMES.filter((n) => portalOf(n) === portal || (portal === 'investor' && n === 'PartnersItemItem' && false));
    let g = await open(size, portal, extra);
    if (!only) for (const t of ROOTS[portal]) { g.errs.length = 0; await tab(g, t); await each(g, portal, `${portal}-${t}`, null); await g.setViewportSize({ width: SIZES[size][0], height: SIZES[size][1] }); }
    for (const n of list) {
      g.errs.length = 0;
      if (WHO[n]) { const z = await open(size, 'card', { ...extra, who: WHO[n] }); await page(z, 'card', n); await each(z, portal, n, n); await z.context().close(); continue; }
      await page(g, portal, n); g = (await each(g, portal, n, n)) ?? g;
      await g.setViewportSize({ width: SIZES[size][0], height: SIZES[size][1] });
      if (await g.evaluate(() => { const n = globalThis.__app.nav; if (n.canGoBack()) n.goBack(); return !document.getElementById('root').textContent; })) { note(n, ['the app is blank after this screen']); await g.context().close(); g = await open(size, portal, extra); }
      await g.waitForTimeout(150);
    }
    await g.context().close();
  }));
}

// The calls that only read, as the app makes them (every other POST changes something).
const READ = /^\/(staff\/(read|passkeys|learn\/section|bug-reports|file)|account\/(read|delete\/state|business|concierge|invoice|referral|settings|support\/(log|file)|confirm\/get)|admin\/(academy|accounting|documents|cards\/simulator|deck|emails|investors)|investor\/(home|updates|read)|partner\/page|auth\/options|public\/(shell|search))$/;

if (mode === 'look') {
  for (const size of arg('size', ['se', 'phone', 'max', 'large', 'side', ...DUO, 'duolarge', 'duoopenlarge', 'ipad', 'land', 'split', 'slide'].join()).split(',')) {
    fs.mkdirSync(path.join(OUT, size, 'first'), { recursive: true }); console.log(size);
    await every(size, async (g, portal, name, _name) => {
      if (name === 'UpdatesItem') await g.waitForTimeout(300);
      if (_name && !(await g.evaluate(() => [...document.querySelectorAll('[aria-label="Back"]')].some((e) => e.checkVisibility())))) note(`${size} ${name}`, ['a page with no way back']);
      note(`${size} ${name}`, [...await layout(g, false), ...g.errs]);
      await g.screenshot({ path: path.join(OUT, size, 'first', `${name}.png`) });   // what a person sees before scrolling
      await tall(g, size); note(`${size} ${name}`, (await layout(g, true)).filter((x) => !/^(small|cut by|wider)/.test(x)));
      if (await g.getByText('This page did not open').count()) note(name, ['the screen failed']);
      await g.screenshot({ path: path.join(OUT, size, `${name}.png`) });
    });
    // the sign-in screens stand over the app
    for (const [who, n] of [['explore', 'SignIn'], ['explore', 'StaffSignIn']]) { if (only && !only.includes(n)) continue; const g = await open(size, who); await g.evaluate((n) => globalThis.__app.nav.navigate(n), n); await quiet(g); note(`${size} ${n}`, [...await layout(g, false), ...g.errs]); await g.screenshot({ path: path.join(OUT, size, `${n}.png`) }); await g.context().close(); }
  }
}

// What the two modes below share: the scroller a person would move, a finger, and a line per check.
const passed = []; const check = (name, ok, more = '') => { if (ok) passed.push(name); else note(name, [`failed ${more}`]); };
const words = (g) => g.evaluate(() => [...document.querySelectorAll('#root, [role=dialog], body > div')].filter((e) => e.checkVisibility()).map((e) => e.innerText).join('\n'));
/** Marks the scroller that holds this text (or the largest one in view) so later steps read the same one. */
const mark = (g, text = '') => g.evaluate((text) => { document.querySelector('[data-pane]')?.removeAttribute('data-pane'); const all = [...document.querySelectorAll('div')].filter((e) => /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.checkVisibility() && !e.closest('[aria-hidden=true]') && e.getBoundingClientRect().width > 0 && (!text || e.innerText.includes(text) || [...e.querySelectorAll('input,textarea')].some((i) => i.value.includes(text) || i.getAttribute('aria-label') === text))); all.sort((a, b) => b.scrollHeight - b.clientHeight - (a.scrollHeight - a.clientHeight)); all[0]?.setAttribute('data-pane', ''); return !!all[0]; }, text);
const pane = (g) => g.evaluate(() => { const e = document.querySelector('[data-pane]'); if (!e || !e.isConnected || !e.checkVisibility()) return null; const r = e.getBoundingClientRect(); return { y: Math.round(e.scrollTop), left: Math.round(e.scrollHeight - e.clientHeight - e.scrollTop), room: e.scrollHeight - e.clientHeight, x: r.left + r.width / 2, top: r.top, bottom: r.bottom }; });
const scrollTo = async (g, y) => { await g.evaluate((y) => { const e = document.querySelector('[data-pane]'); e.scrollTop = y < 0 ? e.scrollHeight : y; }, y); await g.waitForTimeout(250); };
/** One finger from (x, y) by dy points: real touches, so the page scrolls and the app's own gestures run as on a phone. */
async function finger(g, x, y, dy, hold = 0) {
  const send = (type, at) => g.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at === null ? [] : [{ x, y: at }] }), steps = 14;
  await send('touchStart', y); for (let i = 1; i <= steps; i++) { await send('touchMove', y + (dy * i) / steps); await g.waitForTimeout(16); }
  await g.waitForTimeout(hold); await send('touchEnd', null); await g.waitForTimeout(500);
}

if (mode === 'fold') {
  // The phone is folded, opened and turned while it is used. Nothing a person was doing may be lost.
  const ways = [['duo', 'duoopen', 'duotall', 'duo'], ['duoopen', 'duo', 'duotall', 'duoopen'], ['duobeside', 'duoopen', 'duobeside'], ['ipad', 'slide', 'land', 'split', 'ipad'], ['phone', 'side', 'phone']];
  const TYPED = 'Kept while folding';
  // a wider window makes a page shorter, so its end may come nearer: the place is lost when the page is back at its top
  for (const [first, ...then] of ways) {
    const walk = async (g, name, keep) => { for (const s of then) { await fold(g, s); const why = await keep(); check(`${first} to ${s}: ${name}`, !why, why ?? ''); note(`${first} to ${s}: ${name}`, await layout(g, false)); } note(`${first}: ${name}`, g.errs); await g.context().close(); };
    const typed = (g, label) => g.evaluate(({ label, TYPED }) => { const e = [...document.querySelectorAll(`[aria-label="${label}"]`)].filter((x) => x.checkVisibility() && x.value !== undefined); return e.some((x) => x.value === TYPED) ? null : `the typed text is gone (${e.map((x) => x.value).join('|') || 'no box in view'})`; }, { label, TYPED });
    const type = (g, label) => g.locator(`[aria-label="${label}"]:visible`).last().fill(TYPED);
    let g = await open(first, 'card'); await page(g, 'card', 'Support', {}); await type(g, 'Your message'); await walk(g, 'a message being written', () => typed(g, 'Your message'));
    g = await open(first, 'team'); await page(g, 'team', 'StaffInboxItem'); await type(g, 'Reply'); await walk(g, 'a reply being written in a conversation', () => typed(g, 'Reply'));
    g = await open(first, 'team'); await tab(g, 'leads'); await g.getByText('Telegram lead', { exact: true }).first().click(); await quiet(g); await walk(g, 'a row opened from its list', async () => (/Claim this lead/.test(await words(g)) ? null : 'the opened row is gone'));
    g = await open(first, 'explore'); await page(g, 'explore', 'Guide'); await mark(g, 'Getting started'); await scrollTo(g, 500); await walk(g, 'the place in a long page', async () => { const p = await pane(g); return p && p.y >= Math.min(150, p.room - 5) ? null : `scrolled to ${p?.y ?? 'another page'}`; });
    g = await open(first, 'card'); await tab(g, 'activity'); await mark(g, 'This month'); await scrollTo(g, 260); await walk(g, 'the place in a list', async () => { const p = await pane(g); return p && p.y >= Math.min(150, p.room - 5) ? null : `scrolled to ${p?.y ?? 'another page'}`; });
    g = await open(first, 'card'); await tab(g, 'activity'); await g.getByRole('button', { name: 'Filter', exact: true }).first().click(); await g.waitForTimeout(500); await walk(g, 'an open sheet', async () => (await g.getByText('Show these payments').isVisible() ? null : 'the sheet closed'));
    g = await open(first, 'explore'); await g.getByRole('button', { name: 'Chat with us' }).first().click(); await g.waitForTimeout(600); await type(g, 'Your message'); await walk(g, 'a chat question being written in its sheet', () => typed(g, 'Your message'));
    g = await open(first, 'explore'); await g.evaluate(() => globalThis.__app.nav.navigate('SignIn')); await quiet(g); await g.locator('input:visible').first().fill(TYPED); await walk(g, 'the sign-in being typed', () => g.evaluate((t) => ([...document.querySelectorAll('input')].some((x) => x.value === t && x.checkVisibility()) ? null : 'the typed text is gone'), TYPED));
    g = await open(first, 'card'); await page(g, 'card', 'AccountTopup', {}); await g.getByText('BTC', { exact: true }).first().click(); await g.waitForTimeout(400); const step = await words(g); await walk(g, 'the step of a top-up', async () => ((await words(g)).includes('Which coin do you send?') || !step ? 'back at the first step' : null));
    console.log(`${[first, ...then].join(', ')}: done`);
  }
  const g = await open('duoopen', 'explore', { store: { 'ss.piggybank.consent': '' } }); await quiet(g); const n = await g.getByRole('button', { name: 'Decline' }).count(); check('the cookie question stands once on an open phone', n === 1, `${n} times`); await g.context().close();
  console.log(`${passed.length} checks passed`);
}

if (mode === 'touch') {
  // Real touches: a pull counts only from the top of a list with nothing over it, and a conversation never moves under a reader.
  for (const size of arg('size', 'phone,duo,duoopen,duotall,ipad').split(',')) {
    const is = (n, ok, more) => check(`${size}: ${n}`, ok, more);
    let g = await open(size, 'card'); await tab(g, 'updates'); await mark(g, 'Your top-up is on your card');
    let p = await pane(g), asked = 0; g.on('request', (r) => { if (/\/account\/home|\/updates|\/notices/.test(r.url())) asked++; });
    const pull = async (dy, hold = 0) => { p = await pane(g); asked = 0; await finger(g, p.x, p.top + 160, dy, hold); return asked; };
    is('a pull from the top refreshes', await pull(150) > 0);
    await finger(g, p.x, p.bottom - 120, -300); p = await pane(g); is('a list scrolls under the finger', p.room < 5 || p.y > 100, `at ${p.y} of ${p.room}`);
    if (p.room > 60) { await scrollTo(g, 60); is('a pull that begins below the top does not refresh', await pull(260) === 0); is('and it scrolls to the top', (await pane(g)).y === 0); await scrollTo(g, 0); }
    await g.context().close();
    g = await open(size, 'card'); await tab(g, 'activity'); let n = 0; g.on('request', (r) => { if (/\/api\//.test(r.url()) && !/\/(meta|track|public)/.test(r.url())) n++; });
    await g.getByRole('button', { name: 'Filter', exact: true }).first().click(); await g.waitForTimeout(600); n = 0;
    const s = await g.getByText('Show these payments').boundingBox(); await finger(g, s.x + s.width / 2, s.y - 60, 180); is('a drag down in a sheet leaves the page behind it alone', n === 0 && await g.getByText('Show these payments').isVisible(), `${n} calls`);
    await g.context().close();
    // a long conversation, with a message that arrives while an older one is read
    let more = 0, v = 1;
    const long = async (r) => { const q = r.request(), body = q.postData() ?? ''; if (/"name":"live"/.test(body)) return r.fulfill({ json: { ok: true, data: { v } } }); if (!/"name":"inbox_thread"/.test(body)) return r.continue(); const a = await (await r.fetch()).json(), m = a.data.messages[0]; a.data.messages = Array.from({ length: 40 + more }, (_, i) => ({ ...m, id: 1000 + i, direction: i % 2 ? 'out' : 'in', body: `Message ${i + 1} of the talk` })); await r.fulfill({ json: a }); };
    g = await open(size, 'team', { route: long }); await page(g, 'team', 'StaffInboxItem'); await mark(g, 'Message 1 of the talk'); p = await pane(g);
    is('a conversation opens at its newest message', p.room > 100 && p.left < 5, `${p.left} from the end`);
    await finger(g, p.x, p.top + 120, 260); await finger(g, p.x, p.top + 120, 260); const was = await pane(g); is('older messages come with a drag', was.left > 200, `${was.left} from the end`);
    more = 1; v = 2; await g.getByText('Message 41 of the talk').waitFor({ state: 'attached', timeout: 25_000 }).catch(() => {}); await g.waitForTimeout(400); let now = await pane(g);
    is('a new message does not move someone who reads older ones', now && Math.abs(now.y - was.y) < 3 && now.room > was.room, `${was.y} to ${now?.y}`);
    for (let i = 0; i < 12 && (await pane(g)).left > 5; i++) await finger(g, p.x, p.bottom - 100, -300);
    more = 2; v = 3; await g.getByText('Message 42 of the talk').waitFor({ state: 'attached', timeout: 25_000 }).catch(() => {}); await g.waitForTimeout(400); now = await pane(g);
    is('at the end, a new message comes into view', now?.left < 5, `${now?.left} from the end`);
    note(`${size}: conversation`, g.errs); await g.context().close(); console.log(size);
  }
  console.log(`${passed.length} checks passed`);
}

if (mode === 'record') {
  // The answers of the sample build (src/demo): what the sample server says to every screen, with no key, token or address of this
  // machine, and the list of links the Simulator pictures open (scripts/shots/screens.json).
  const APP = path.join(import.meta.dirname, '../..'), all = {}, bare = '/api/m/v1', LONG = 30, refused = new Set();
  const short = (v) => (Array.isArray(v) ? v.slice(0, LONG).map(short) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, short(x)])) : v);
  const route = async (r) => {
    const q = r.request(), u = new URL(q.url()), p = u.pathname.slice(bare.length), a = await r.fetch(), j = await a.json().catch(() => null);
    if (j?.ok && (q.method() === 'GET' ? !/^\/public\/key/.test(p) : READ.test(p))) all[`${q.method()} ${p}${u.search} ${q.postData() ?? ''}`.trim()] ??= short(j);
    else if (j && !j.ok && (q.method() === 'GET' || READ.test(p)) && !/^\/(staff\/me|investor)/.test(p)) refused.add(`${p} ${(q.postData() ?? '').slice(0, 80)}: ${j.error}`);
    await r.fulfill({ response: a });
  };
  // the cardholder first, so the shared pages are hers; then the screens other accounts own
  for (const portal of ['card', 'explore', 'team', 'admin', 'investor']) {
    const g = await open('phone', portal, { route }); for (const t of ROOTS[portal]) await tab(g, t);
    for (const n of NAMES.filter((x) => portalOf(x) === portal && !WHO[x])) await page(g, portal, n);
    if (portal === 'team') { await tab(g, 'leads'); await g.getByText('Dashboard', { exact: true }).last().click(); await quiet(g); }   // an answer behind a tab of its own
    await g.context().close();
  }
  for (const [n, who] of Object.entries(WHO)) { const g = await open('phone', 'card', { route, who }); await page(g, 'card', n); await g.context().close(); }
  let text = JSON.stringify(all, null, 1);
  text = text.replaceAll('@mail.example.test', '@example.test').replaceAll(S.base, 'https://piggybank.cards').replaceAll(S.base.replace(/^https?:\/\//, ''), 'piggybank.cards').replaceAll(F.partner.secret, 'A'.repeat(43)).replace(/\b(\w+ )?Blowfish\b/g, (_, w) => (w === 'own ' ? 'own' : `${w ?? ''}issuer`)).replace(/faketx_[0-9a-f]+/g, 'sample_transaction').replace(/(\b|0x)[0-9a-f]{64}\b/g, 'sample');
  for (const [k, v] of Object.entries({ card: F.card, biz: F.biz, amy: F.amy, investor: F.investor, staff: S.staff.pb_staff_dev })) if (text.includes(v)) throw new Error(`the ${k} token is in the recording`);
  fs.writeFileSync(path.join(APP, 'src/demo/answers.json'), text + '\n');
  const site = JSON.parse(fs.readFileSync(path.join(APP, 'parity.json'))), fill = { AccountCardsItemReveal: id.card, AccountInvoicesItem: id.invoice, AccountTransactionsItem: id.tx, StaffCardholdersItem: id.holder, StaffChatItem: id.chat, StaffInboxItem: id.tg, StaffLeadsItem: id.lead, StaffAcademyItem: F.lesson, InvestorRead: 'business-plan' };
  const links = Object.entries(site).filter(([p, n]) => NAMES.concat('Card').includes(n) && !/^(AccountConfirm|InvestorSignIn|AccountRecover|NotFound|Unsubscribe|PartnersItemItem)$/.test(n) && (!P[n] || all[`GET /page${P[n] === '/' ? '' : P[n]}`]?.data?.status === 'ok')).map(([p, n]) => ({ name: n, path: (P[n] ?? p.replace(/\[[^\]]+\]/, fill[n] ?? 'x')).slice(1) }));
  const main = ['Card', 'AccountTransactions', 'StaffInboxItem', 'Admin', 'Home', 'AccountTopup', 'AccountCards', 'Staff', 'Updates', 'Settings'];
  links.sort((a, z) => (main.indexOf(a.name) + 1 || 99) - (main.indexOf(z.name) + 1 || 99)); const seen = new Set();
  fs.writeFileSync(path.join(APP, 'scripts/shots/screens.json'), `[\n${links.filter((x) => !seen.has(x.name) && seen.add(x.name)).map((x) => JSON.stringify(x)).join(',\n')}\n]\n`);
  console.log(`${Object.keys(all).length} answers, ${Math.round(text.length / 1024)} KB, ${seen.size} links`); for (const x of refused) note("record", [`the server refused ${x}`]);
}

if (mode === 'links') {
  // The sample build (build.sh with PB_DEMO=1): every link of scripts/shots/screens.json opens its own screen with no server at all.
  const list = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../shots/screens.json')));
  for (const size of arg('size', 'phone,duoopen').split(',')) {
    fs.mkdirSync(path.join(OUT, `links-${size}`), { recursive: true });
    const [w, h, , safe] = SIZES[size], cx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, colorScheme: 'dark' }), g = await cx.newPage(); g.errs = []; g.on('pageerror', (e) => g.errs.push(`page error: ${e.message.slice(0, 160)}`));
    g.on('console', (m) => { if (/^sample build: no answer for/.test(m.text()) && !/ \/(public\/(track|key)|staff\/push|push)/.test(m.text())) g.errs.push(m.text().slice(0, 200)); });
    await g.route((u) => u.pathname.startsWith('/api/') || u.hostname !== '127.0.0.1', (r) => { g.errs.push(`asked the network: ${r.request().url().slice(0, 90)}`); return r.abort(); });
    await edges(g, safe); await g.goto(BASE); await g.waitForFunction(() => globalThis.__app?.nav.isReady()); await g.waitForTimeout(500);
    for (const s of list) {
      g.errs.length = 0; await g.evaluate((u) => globalThis.__tap(u), `/${s.path}`); await quiet(g, 3000); const t = await words(g);
      check(`${size} ${s.name}`, !/did not open|sample build|Try again|not in the app yet|Page not found|Welcome to PiggyBank|Team sign-in|No connection/.test(t) && t.trim().length > 40, `shows "${(/.*(did not open|sample build|Try again|Page not found|Welcome to PiggyBank|Team sign-in|No connection).*/.exec(t)?.[0] ?? t.slice(0, 60)).replace(/\n/g, ' ')}"`);
      note(`${size} ${s.name}`, g.errs); await g.screenshot({ path: path.join(OUT, `links-${size}`, `${s.name}.png`) });
    }
    // a link to a tab itself comes back to that tab's first page, from a page on top of it, beside it, or opened before the window grew
    for (const wide of [false, true]) {
      const open = async (u) => { await g.evaluate((x) => globalThis.__tap(x), u); await quiet(g, 3000); };
      await open('/account'); if (wide) await g.setViewportSize({ width: 393, height: 852 });
      await open('/account/topup'); check(`${size} top-up opens`, /Which coin do you send/.test(await words(g)), 'the page is not there');
      if (wide) { await g.setViewportSize({ width: w, height: h }); await g.waitForTimeout(400); }
      await open('/account'); const t = await words(g);
      check(`${size} back to the card${wide ? ' after the window grew' : ''}`, /My card/.test(t) && !/Which coin do you send/.test(t), 'the page on top stayed');
    }
    await cx.close();
  }
  console.log(`${passed.length} links open`);
}

if (mode === 'crash') {
  const empty = (v) => (Array.isArray(v) ? [] : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, empty(x)])) : v);
  const shapes = {
    empty: async (r) => { const a = await r.fetch(); const j = await a.json().catch(() => null); await r.fulfill({ status: a.status(), json: j?.ok ? { ...j, data: empty(j.data) } : j }); },
    missing: async (r) => r.fulfill({ status: 200, json: { ok: true, data: null } }),
    refused: async (r) => r.fulfill({ status: 500, json: { ok: false, code: 'refused', error: 'Something went wrong. Try again.' } }),
    html: async (r) => r.fulfill({ status: 502, contentType: 'text/html', body: '<html>bad gateway</html>' }),
    offline: async (r) => r.abort()
  };
  const start = /\/(meta|staff\/me|public\/shell)$/;
  for (const [k, f] of Object.entries(shapes)) {
    if (!arg('shape', Object.keys(shapes).join()).split(',').includes(k)) continue;
    let caught = [], stuck = [];
    await every('phone', async (g, _p, name) => {
      const t = await g.evaluate(() => ({ all: document.getElementById('root').innerText, wait: [...document.querySelectorAll('[aria-label="Loading"]')].some((e) => e.checkVisibility()) }));
      if (!t.all.trim()) note(`${k} ${name}`, ['blank app']); if (/This page did not open/.test(t.all)) caught.push(name); if (t.wait) stuck.push(name);
      note(`${k} ${name}`, g.errs.filter((e) => /page error/.test(e)));
    }, { route: async (r) => { const u = new URL(r.request().url()).pathname, body = r.request().postData() ?? ''; if (start.test(u) || /"name":"(gate|agreement)"/.test(body)) return r.continue(); try { await f(r); } catch { await r.abort().catch(() => {}); } } });
    console.log(`${k}: ${NAMES.length} screens. Shown as "did not open": ${caught.join(', ') || 'none'}. Still loading: ${stuck.join(', ') || 'none'}`);
    if (k !== 'missing') for (const n of caught) note(`${k} ${n}`, ['the screen failed']);
    for (const n of stuck) note(`${k} ${n}`, ['still loading after 6 seconds']);
  }
}

if (mode === 'shots') {
  // The store pictures: the real screens as the demo account (scripts/demo-account.mjs), under the captions of store/screenshots.json.
  const { randomBytes } = await import('node:crypto'), { execFileSync } = await import('node:child_process'), STORE = path.join(import.meta.dirname, '../../store'), list = JSON.parse(fs.readFileSync(path.join(STORE, 'screenshots.json')));
  const pw = randomBytes(12).toString('hex'), email = 'demo@example.test', who = `(select id from pb.cardholder where email = '${email}')`;
  execFileSync(process.execPath, ['--experimental-strip-types', '--no-warnings', path.join(import.meta.dirname, '../demo-account.mjs')], { env: { ...process.env, PB_STAGE: 'dev', DATABASE_URL: S.db, DEMO_EMAIL: email, DEMO_PASSWORD: pw } });
  F.sql(`update pb.cardholder set pin_hash = crypt('${randomBytes(6).toString('hex')}', gen_salt('bf')), pin_set_at = now() where email = '${email}'`);
  [['card_auth_ok', 'Payment at Corner Grocer', '$36.45 at Corner Grocer. You earned 36 points.', 1], ['fund_credited', 'Your top-up is on your card', 'It took 2 minutes and one fee. Your balance is ready to spend.', 2], ['card_auth_ok', 'Payment at Harbour Pharmacy', '$14.80 at Harbour Pharmacy. You earned 14 points.', 28]].forEach(([c, t, x, h], i) =>
    F.sql(`insert into pb.holder_notice (cardholder_id, code, title, body, link, dedupe, created_at) values (${who}, '${c}', '${t}', '${x}', '/account', 'demo_${i}_${pw}', now() - interval '${h} hours')`));
  const a = await (await fetch(`${S.base}/api/m/v1/auth/password`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-pb-build': '1', 'cf-connecting-ip': '192.0.2.99' }, body: JSON.stringify({ email, password: pw }) })).json();
  if (!a.ok) throw new Error(a.error);
  const RATIO = { 'iphone-6.9': 3, 'ipad-13': 2, 'android-phone': 3, 'android-tablet-7': 2, 'android-tablet-10': 2, 'iphone-duo-outer': 3, 'iphone-duo-inner': 3 };
  // iPhone Duo: the app keeps its own window (folded, or open and wide) with the strip at the right where the phone shows its status
  const FOLD = { 'iphone-duo-outer': 'duo', 'iphone-duo-inner': 'duoopen' };
  const only3 = only ? only.split(',') : Object.keys(list.devices);
  for (const dev of only3) {
    const [W, H] = list.devices[dev], k = RATIO[dev], w = W / k, h = H / k, band = Math.round(h * 0.17), side = Math.round(w * 0.06), iw = w - side * 2, wide = w >= 700;
    let vw = Math.round(iw * (wide ? 1 : 1.12)), vh, safe = null, sw = iw, top = band, head = 0, font = Math.round(Math.min(w * 0.072, 46)), radius = `${wide ? 22 : 28}px 28px 0 0`;
    if (FOLD[dev]) {
      [vw, vh, , safe] = SIZES[FOLD[dev]]; radius = '30px';
      // folded: the whole screen under the caption. Open: the wide screen across the upright picture, caption above it
      if (dev === 'iphone-duo-outer') sw = Math.round(vw * (h - band - 12) / vh); else { sw = Math.round(w * 0.94); top = Math.round(h * 0.39); head = Math.round(h * 0.13); font = 46; }
    }
    const scale = sw / vw; vh ??= Math.round((h - band) / scale);
    const sh = vh * scale, status = safe ? `<div style="position:absolute;right:0;top:${22 * scale}px;width:${84 * scale}px;display:flex;flex-direction:column;align-items:center;gap:${8 * scale}px;color:#fff;font-weight:600;font-size:${15 * scale}px"><div>9:41</div><svg width="${26 * scale}" height="${13 * scale}" viewBox="0 0 24 12"><rect x=".5" y=".5" width="20" height="11" rx="3" fill="none" stroke="#fff" opacity=".5"/><rect x="2" y="2" width="17" height="8" rx="1.5" fill="#fff"/><rect x="21.5" y="4" width="2" height="4" rx="1" fill="#fff" opacity=".5"/></svg></div>` : '';
    fs.rmSync(path.join(STORE, 'screenshots', dev), { recursive: true, force: true }); fs.mkdirSync(path.join(STORE, 'screenshots', dev), { recursive: true });
    for (const [i, shot] of list.shots.entries()) {
      const cx = await b.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: k * scale, hasTouch: true, reducedMotion: 'reduce', colorScheme: 'dark' });
      await cx.addInitScript((t) => { localStorage.setItem('ss.piggybank.consent', 'no'); localStorage.setItem('ss.piggybank.token', t); }, a.data.token);
      const g = await cx.newPage(); await edges(g, safe ?? [0, 0, 0, 0]); await g.route('**/api/m/v1/meta', async (r) => { const x = await r.fetch(), j = await x.json(); await r.fulfill({ json: { ...j, data: { ...j.data, test: false } } }); });
      await g.goto(BASE); await g.waitForFunction(() => globalThis.__app?.nav.isReady()); await g.waitForTimeout(400);
      const t = { Card: 'card', AccountTransactions: 'activity', Updates: 'updates' }[shot.screen];
      if (t) await tab(g, t); else await page(g, 'card', shot.screen, {});
      await g.waitForTimeout(600);
      // where the list stands beside what was chosen, choose one, so no half of the picture is empty
      const pick = { AccountTransactions: 'Corner Grocer', Updates: 'Payment at Corner Grocer' }[shot.screen];
      if (pick && (dev === 'iphone-duo-inner' || dev === 'ipad-13')) { for (const row of (await g.getByText(pick, { exact: true }).all()).reverse()) if (await row.click({ timeout: 1500 }).then(() => true, () => false)) break; await quiet(g); }
      const pic = (await g.screenshot({ type: 'png' })).toString('base64'); await cx.close();
      const fx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: k }), p = await fx.newPage();
      await p.setContent(`<body style="margin:0;background:linear-gradient(160deg,#F85AB0,#AD36A7 45%,#111116 85%);height:${h}px;overflow:hidden;position:relative;font-family:Inter,'Helvetica Neue',Arial,sans-serif"><div style="position:absolute;top:${head}px;left:${side}px;width:${iw}px;height:${top - head}px;display:flex;align-items:center;justify-content:center;text-align:center;color:#fff;font-weight:800;font-size:${font}px;line-height:1.15;text-wrap:balance">${shot.caption}</div><div style="position:absolute;top:${top}px;left:${(w - sw) / 2}px;width:${sw}px;height:${sh}px;border-radius:${radius};overflow:hidden;box-shadow:0 0 0 5px #000,0 0 0 6px #5b5b66"><img src="data:image/png;base64,${pic}" style="display:block;width:${sw}px;height:${sh}px">${status}</div></body>`);
      await p.waitForTimeout(150); await p.screenshot({ path: path.join(STORE, 'screenshots', dev, `0${i + 1}.png`), omitBackground: false }); await fx.close();
    }
    console.log(dev);
  }
}

if (mode === 'tap') {
  // Every control once. A write is answered with a plain refusal here, so a tap changes nothing and still has to say something.
  const route = async (r) => { const q = r.request(), u = new URL(q.url()).pathname; if (q.method() === 'GET' || READ.test(u.slice('/api/m/v1'.length))) return r.continue(); return r.fulfill({ status: 200, json: { ok: false, code: 'refused', error: 'Refused by the test.' } }); };
  let taps = 0; const dead = [];
  const controls = (g) => g.evaluate(() => { for (const e of document.querySelectorAll('[data-tap]')) e.removeAttribute('data-tap'); const vis = (e) => { const r = e.getBoundingClientRect(); if (!r.width || !r.height || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || e.closest('[aria-hidden=true]')) return false; return true; }; let i = 0; return [...document.querySelectorAll('button,[role=button],[role=link],[role=radio],[role=checkbox],[role=switch],input[type=checkbox]')].filter((e) => vis(e) && !e.closest('[role=tablist]')).map((e) => { e.setAttribute('data-tap', String(i)); return { i: i++, label: (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 60), off: e.getAttribute('aria-disabled') === 'true' || e.disabled, chosen: e.getAttribute('aria-checked') === 'true' || e.getAttribute('aria-selected') === 'true' }; }); });
  const state = (g) => g.evaluate(() => { const n = globalThis.__app.nav; return JSON.stringify(n.getRootState(), (k, v) => (k === 'key' ? undefined : v)).length + '|' + document.getElementById('root').parentElement.innerText + '|' + document.getElementById('root').innerHTML.replace(/ data-tap="\d+"/g, '') + '|' + document.querySelectorAll('[aria-checked=true],[aria-selected=true],[aria-expanded=true],input:checked').length + '|' + (globalThis.__alerts?.length ?? 0) + '|' + (globalThis.__shared?.length ?? 0) + '|' + (globalThis.__opened?.length ?? 0) + '|' + scrollY; });
  await Promise.all(Object.keys(HOME).map(async (portal) => {
    const fresh = async (who) => { const g = await open('phone', portal, { route, who }); await g.evaluate(() => { globalThis.__opened = []; globalThis.open = (u) => { globalThis.__opened.push(u); return null; }; globalThis.__answer = 'cancel'; }); g.calls = 0; g.on('request', () => { g.calls++; }); g.on('popup', (p) => p.close()); return g; };
    let g = await fresh();
    const list = [...(only ? [] : ROOTS[portal].map((t) => ({ t }))), ...NAMES.filter((n) => portalOf(n) === portal).map((n) => ({ n }))];
    for (const x of list) {
      const biz = WHO[x.n]; if (biz) { await g.context().close(); g = await fresh(biz); }
      const show = async () => { await go(g, HOME[portal][0]); if (x.t) { await tab(g, x.t); } else { await tab(g, HOME[portal][1]); await page(g, portal, x.n); } await g.setViewportSize({ width: 393, height: 2600 }); await g.waitForTimeout(200); };
      const name = x.n ?? `${portal}-${x.t}`; await show();
      const first = await controls(g), seen = new Set();
      const max = 45;
      for (const c of first.slice(0, 400)) {
        const key = c.label.replace(/[0-9a-f-]{6,}|\d+/g, '#'); if (seen.has(key) || c.off || /^(Sign out|Refresh)$/.test(c.label) || seen.size >= max) continue; seen.add(key);
        const now = (await controls(g)).find((y) => y.label === c.label && !y.off); if (!now) { await show(); }
        const at = now ?? (await controls(g)).find((y) => y.label === c.label && !y.off); if (!at) continue;
        const was = await state(g), calls = g.calls; g.errs.length = 0; taps++;
        await g.locator(`[data-tap="${at.i}"]`).first().click({ timeout: 3000, force: true }).catch((e) => note(`${name} "${c.label}"`, [`could not be tapped: ${e.message.split('\n')[0]}`]));
        await g.waitForTimeout(260);
        const is = await state(g);
        if (is === was && g.calls === calls && !c.chosen) { await g.waitForTimeout(700); if ((await state(g)) === was && g.calls === calls) dead.push(`${name} "${c.label}"`); }
        if (await g.getByText('This page did not open').count()) note(`${name} "${c.label}"`, ['the screen failed']);
        note(`${name} "${c.label}"`, g.errs);
        if (is !== was) { if (!(await g.evaluate(() => document.getElementById('root').innerText.trim()))) { note(`${name} "${c.label}"`, ['blank app']); await g.context().close(); g = await fresh(biz); } await g.keyboard.press('Escape'); await g.evaluate(() => { const c = [...document.querySelectorAll('[role=button][aria-label=Close],button[aria-label=Close]')].filter((e) => e.checkVisibility()); c.pop()?.click(); }); await g.waitForTimeout(120); await show(); }
      }
      if (biz) { await g.context().close(); g = await fresh(); }
    }
    await g.context().close();
  }));
  console.log(`${taps} taps. No visible answer: ${dead.length}`); for (const d of dead) console.log(`  dead? ${d}`);
}
fs.writeFileSync(path.join(WORK, `problems-${mode}.txt`), problems.join('\n') + '\n');
console.log(`${mode}: ${problems.length} problems`);
await b.close(); srv.close(); process.exit(problems.length ? 1 : 0);
