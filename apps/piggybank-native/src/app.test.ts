import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';
import { afterFee, byDay, checkLines, grossFor, made, perDollar, screenFor, txState } from './account.ts';
import { CATEGORIES, tapUrl } from './alerts.ts';
import { addMonths, monthGrid, splitStamp } from './dates.ts';
import { placeOf, sitePath } from './links.ts';
import { GRACE_MS, covered, onAppState } from './lock.ts';
import { NO_ANSWER, isEnded, limitFor, timed } from './net.ts';
import { seal, unseal } from './seal.ts';
import { TITLES } from './titles.ts';
import { snapshot } from './widget-data.ts';
import { frameOrigin, staysInFrame } from '../modules/issuer-frame/rules.ts';
import { categoryOf } from '../../../src/server/mobile-push.ts';

// One test for each fault of the December audit that code can prove, so none of them comes back.
const root = join(import.meta.dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const files = (d: string): string[] => readdirSync(join(root, d)).flatMap((f) => { const p = join(d, f); return statSync(join(root, p)).isDirectory() ? files(p) : /\.tsx?$/.test(f) && !/\.test\.ts$/.test(f) ? [p] : []; });
const all = [...files('src'), 'App.tsx'];
const T = 'A'.repeat(43);

test('every link into the app opens its own place (audit 1, 2, 35)', () => {
  assert.deepEqual(placeOf(`https://piggybank.cards/account/verify?t=${T}`), { k: 'verify', t: T });
  assert.deepEqual(placeOf(`piggybank://verify?t=${T}`), { k: 'verify', t: T });
  assert.deepEqual(placeOf('https://piggybank.cards/account/verify?t=short'), { k: 'sign-in' });
  assert.equal(placeOf(`https://evil.test/account/verify?t=${T}`), null);
  assert.equal(placeOf('https://piggybank.cards.evil.test/fees'), null);
  assert.deepEqual(placeOf(`https://piggybank.cards/account/email?t=${T}`), { k: 'email', t: T });
  assert.deepEqual(placeOf(`https://piggybank.cards/account/email?stop=${T}`), { k: 'email', t: T, stop: true });
  assert.deepEqual(placeOf(`https://piggybank.cards/account/confirm?t=${T}`), { k: 'go', portal: 'card', tab: 'card', name: 'AccountConfirm', params: { t: T } });
  assert.equal(placeOf(`https://piggybank.cards/investor/in/${T}`)?.k, 'investor');
  assert.deepEqual(placeOf('/account/transactions'), { k: 'go', portal: 'card', tab: 'activity' });
  assert.deepEqual(placeOf('/investor/read/business-plan'), { k: 'go', portal: 'investor', tab: 'documents', name: 'InvestorRead', params: { slug: 'business-plan' } });
  assert.deepEqual(placeOf('/shortcut/freeze'), { k: 'freeze' });
  for (const p of ['/fees', '/tiers', '/guides/top-up']) assert.equal(placeOf(p)?.k, 'go', p);
  for (const p of ['/api/health', '/go/telegram', '/sign-in', '/fake-issuer/x', 'https://example.com/fees']) assert.equal(placeOf(p), null, p);
  assert.equal(sitePath('piggybank://fees'), '/fees');
});
test('a tapped alert opens the page it is about, in both portals (audit 8)', () => {
  assert.equal(tapUrl({ url: '/account/topup' }), '/account/topup');
  assert.deepEqual(placeOf('/staff'), { k: 'go', portal: 'team', tab: 'today' });
  assert.deepEqual(placeOf('/staff/cases'), { k: 'go', portal: 'team', tab: 'more', name: 'StaffCases', params: {} });
  assert.deepEqual(placeOf('/staff/leads/7'), { k: 'go', portal: 'team', tab: 'leads', name: 'StaffLeadsItem', params: { id: '7' } });
  assert.deepEqual(placeOf('/admin/self-healing'), { k: 'go', portal: 'admin', tab: 'overview', name: 'AdminSelfHealing' });
  assert.equal(tapUrl({ url: 'https://evil.test' }), null); assert.equal(tapUrl({ url: '//evil.test' }), null); assert.equal(tapUrl(null), null);
  assert.equal(tapUrl({ url: '/account' }, 'ok'), null); assert.equal(tapUrl({}, 'not_me'), '/shortcut/freeze');
});
test('the app knows every set of alert buttons the server names', () => {
  const ids = CATEGORIES.map((c) => c.id);
  for (const tag of ['transactions', 'funding', 'support', 'cases']) assert.ok(ids.includes(categoryOf({ tag, url: '/account' })!), tag);
  for (const c of CATEGORIES) assert.ok(c.actions.length && c.actions.every((a) => a.title));
});
test('Face ID is asked once after a real absence, never because of its own sheet (audit 3)', () => {
  let a = { since: null as number | null }, asked = 0;
  for (let i = 0; i < 30; i++) for (const s of ['inactive', 'active']) { const r = onAppState(a, s, i * 100, false); a = r.away; if (r.ask) asked++; }
  assert.equal(asked, 0);
  a = onAppState({ since: null }, 'background', 0, false).away;
  assert.equal(onAppState(a, 'active', GRACE_MS - 1, false).ask, false);
  assert.equal(onAppState(a, 'active', GRACE_MS, false).ask, true);
  assert.equal(onAppState(a, 'active', GRACE_MS, true).ask, false);
  assert.equal(covered('inactive', false), true); assert.equal(covered('active', false), false);
});
test('no call waits for good, and a write with no answer says to look first (audit 7)', async () => {
  const never = () => new Promise<never>(() => {});
  const quick = (write: boolean) => () => ({ ms: 20, write });
  await assert.rejects(timed(never, undefined, quick(false))('https://x.test/meta', { method: 'GET', headers: {} }));
  const r = await timed(never, undefined, quick(true))('https://x.test/account/act', { method: 'POST', headers: {} });
  assert.deepEqual(await r.json(), { ok: false, code: 'offline', error: NO_ANSWER });
  assert.ok(limitFor('https://x.test/api/m/v1/account/topup', 'GET').ms <= 9000);
  assert.equal(limitFor('https://x.test/api/m/v1/account/act', 'POST').write, true);
});
test('a session that ended is told apart from a wrong code (audit 22)', async () => {
  const over = { ok: false, code: 'auth', error: 'Sign in again.' };
  assert.equal(isEnded('https://x.test/account/home', over), true);
  assert.equal(isEnded('https://x.test/staff/second-factor', over), false);
  assert.equal(isEnded('https://x.test/account/home', { ok: true }), false);
  let told = 0;
  const f = timed(async () => ({ status: 401, json: async () => over }), () => { told++; });
  await f('https://x.test/account/home', { method: 'POST', headers: { authorization: 'Bearer t' } });
  await f('https://x.test/account/home', { method: 'POST', headers: {} });
  assert.equal(told, 1);
});
test('the copy on the phone opens only with its key and under its own name (audit 6)', () => {
  const key = new Uint8Array(32).fill(7), nonce = new Uint8Array(12).fill(1), copy = { at: '2026-12-24T10:00:00Z', data: { balance_cents: 4800 } };
  const f = seal(key, nonce, 'home', copy);
  assert.deepEqual(unseal(key, 'home', f), copy);
  assert.ok(!Buffer.from(f).toString('latin1').includes('4800'));
  assert.equal(unseal(new Uint8Array(32), 'home', f), null); assert.equal(unseal(key, 'txs', f), null);
  f[20]! ^= 1; assert.equal(unseal(key, 'home', f), null);
});
test('an amount and its state are apart, and a declined payment is not money spent (audit 42)', () => {
  assert.equal(txState({ status: 'declined', refunded_cents: 0 }).tone, 'bad');
  assert.equal(txState({ status: 'settled', refunded_cents: 0 }).tone, undefined);
  assert.equal(byDay([{ at: '2026-12-24T15:00:00Z' }, { at: '2026-12-24T12:00:00Z' }, { at: '2026-12-23T12:00:00Z' }]).length, 2);
  assert.equal(afterFee(100, 200), 9800); assert.ok(afterFee(grossFor(100, 200) / 100, 200) >= 10_000);
});
test('dates for the pickers', () => {
  const g = monthGrid('2026-12'); assert.equal(g[0]![1], '2026-12-01'); assert.ok(g.every((w) => w.length === 7)); assert.equal(g.flat().filter(Boolean).length, 31);
  assert.equal(addMonths('2026-12', 1), '2027-01'); assert.deepEqual(splitStamp('2026-12-24T09:30'), { day: '2026-12-24', clock: '09:30' });
});
test('the widget has words in every state and never says "sign in" to a person who is signed in', () => {
  const home = (cards: unknown[], recent: unknown[] = []) => ({ balance_cents: 4800, cards, recent }) as never;
  const states = [snapshot(null, false), snapshot(home([]), true), snapshot(home([{ status: 'active', nickname: 'Daily', last4: '4242' }]), false), snapshot(home([{ status: 'frozen', nickname: '', last4: null }]), true)];
  for (const s of states) assert.ok(s.title && s.line, JSON.stringify(s));
  assert.ok(states.slice(1).every((s) => s.state !== 'signed_out' && !/sign in/i.test(s.line)));
  assert.equal(states[2]!.balance, 'Balance hidden'); assert.equal(states[3]!.title, 'Your card');
  // what stands there before any snapshot: words in the Android layout itself and in the Swift defaults, and no line that starts hidden is the only one
  assert.match(read('widget/module/android/src/main/res/layout/card_widget.xml'), /@string\/card_widget_title[\s\S]*@string\/card_widget_line/);
  assert.match(read('targets/card-widget/CardWidget.swift'), /title = "PiggyBank", line = "Open the app to see your card here"/);
  for (const f of ['widget/module/ios/CardWidgetModule.swift', 'targets/card-widget/CardWidget.swift', 'targets/card-widget/expo-target.config.js', 'app.config.js']) assert.ok(read(f).includes('group.cards.piggybank.app'), `${f}: one shared storage`);
});
test('the widget is in a build only when the flag asks for it', () => {
  const make = createRequire(import.meta.url)('../app.config.js') as (x: { config: Record<string, unknown> }) => { plugins: unknown[]; extra: { flags: { widget: boolean } } };
  const config = JSON.parse(read('app.json')).expo;
  delete process.env.PB_WIDGET; assert.equal(make({ config }).extra.flags.widget, false); assert.ok(!JSON.stringify(make({ config })).includes('apple-targets'));
  process.env.PB_WIDGET = '1'; assert.equal(make({ config }).extra.flags.widget, true); delete process.env.PB_WIDGET;
});
test('the card issuer page stays in its own frame, and that frame is the only web view', () => {
  assert.equal(frameOrigin('https://cards.issuer.test/show?x=1'), 'https://cards.issuer.test'); assert.equal(frameOrigin('http://issuer.test'), null); assert.equal(frameOrigin('javascript:alert(1)'), null);
  assert.equal(staysInFrame('https://cards.issuer.test', 'https://cards.issuer.test/next'), true); assert.equal(staysInFrame('https://cards.issuer.test', 'https://cards.issuer.test.evil.test/'), false);
  const web = [...all, ...files('modules')].filter((f) => read(f).includes('react-native-webview'));
  assert.deepEqual(web, ['modules/issuer-frame/index.tsx']);
  assert.ok(!/injectedJavaScript|onMessage/.test(read(web[0]!)));
});
test('every screen has a title, and none shows it by accident of its file name', () => {
  const names = files('src/screens').filter((f) => f.endsWith('index.ts')).flatMap((f) => [...(/registerScreens\(\{([^}]+)\}/.exec(read(f))?.[1] ?? '').matchAll(/\w+/g)].map((m) => m[0]));
  assert.ok(names.length > 90, String(names.length));
  assert.deepEqual(names.filter((n) => !TITLES[n]), []);
  for (const l of ['/account/cards', '/account/topup', '/account/tier', '/account/security']) assert.ok(names.includes(screenFor(l)!.name), l);
});
test('the parts that caused faults stay out of the code', () => {
  const has = (re: RegExp) => all.filter((f) => re.test(read(f)));
  assert.deepEqual(has(/requestMediaLibraryPermissionsAsync/), [], 'the system photo picker needs no permission (audit 19)');
  assert.deepEqual(has(/native-app\/(ui|theme|PullActions)'/), [], 'the fixed copies in src/ui are used');
  assert.deepEqual(has(/coming soon|opens soon/i), [], 'stores refuse unfinished features');
  assert.deepEqual(has(/YYYY-MM-DD/), [], 'dates are picked, not typed (audit 39)');
  assert.deepEqual(has(/addEventListener\('url'/), ['App.tsx'], 'one place takes links (audit 2, 34)');
  assert.deepEqual(has(/[\u2013\u2014]/), []);
});
test('the phone build is set up for the stores (audit 10, 18, 24, 40)', () => {
  const e = JSON.parse(read('app.json')).expo, eas = JSON.parse(read('eas.json'));
  assert.equal(e.userInterfaceStyle, 'dark'); assert.ok(e.plugins.includes('expo-system-ui'));
  for (const p of ['SYSTEM_ALERT_WINDOW', 'WRITE_EXTERNAL_STORAGE', 'READ_EXTERNAL_STORAGE', 'RECORD_AUDIO']) assert.ok(e.android.blockedPermissions.includes(`android.permission.${p}`), p);
  assert.ok(e.ios.associatedDomains.includes('webcredentials:piggybank.cards')); assert.ok(e.ios.privacyManifests.NSPrivacyAccessedAPITypes.length >= 4);
  assert.equal(e.extra.flags.tier_buy_ios, false); assert.equal(e.extra.flags.game_ios, false);
  assert.equal(eas.build.production.autoIncrement, true); assert.ok(!JSON.stringify(eas).includes('"channel"'));
});
test('the Android alert icon is a white shape on nothing', async () => {
  const { inflateSync } = await import('node:zlib');
  const b = readFileSync(join(root, 'assets/notification-icon.png'));
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20); assert.deepEqual([w, h, b[25]], [96, 96, 6], '96 px, with transparency');
  const parts: Buffer[] = []; for (let i = 8; i < b.length;) { const n = b.readUInt32BE(i); if (b.toString('latin1', i + 4, i + 8) === 'IDAT') parts.push(b.subarray(i + 8, i + 8 + n)); i += 12 + n; }
  const raw = inflateSync(Buffer.concat(parts)), px = Buffer.alloc(w * h * 4), row = w * 4;
  for (let y = 0; y < h; y++) for (let x = 0; x < row; x++) {
    const f = raw[y * (row + 1)]!, v = raw[y * (row + 1) + 1 + x]!, a = x >= 4 ? px[y * row + x - 4]! : 0, u = y ? px[(y - 1) * row + x]! : 0, c = x >= 4 && y ? px[(y - 1) * row + x - 4]! : 0;
    const p = a + u - c, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - c);
    px[y * row + x] = v + (f === 1 ? a : f === 2 ? u : f === 3 ? (a + u) >> 1 : f === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? u : c) : 0);
  }
  let clear = 0, solid = 0;
  for (let i = 0; i < px.length; i += 4) { if (px[i + 3] === 0) clear++; else { assert.ok(px[i]! > 250 && px[i + 1]! > 250 && px[i + 2]! > 250); if (px[i + 3] === 255) solid++; } }
  assert.ok(clear > 1500 && solid > 1500, `${clear} clear, ${solid} solid`);
});

test('a physical card in the post is not offered as a card to use, and says it is on its way', () => {
  assert.deepEqual(['pending_issue', 'pending_ship', 'shipped', 'active', 'frozen'].map(made), [false, false, true, true, true]);
  assert.match(read('src/screens/account/parts.tsx'), /pending_ship[\s\S]{0,120}On its way to you/);
});

test('plain words: one point, one line about the PIN, and an empty answer never leaves a blank page', () => {
  assert.equal(perDollar(1), '1 point per dollar'); assert.equal(perDollar(1.5), '1.5 points per dollar');
  const checks = { mine: [{ key: 'pin', severity: 'warn', message: 'No PIN is set.', fix: 'Set one.' }, { key: 'email', severity: 'warn', message: 'No email.', fix: 'Add one.' }], businesses: [] };
  assert.deepEqual(checkLines(checks, false).map((l) => l.key), ['me:email']); assert.equal(checkLines(checks).length, 2);
  assert.match(read('src/screens/account/parts.tsx'), /none \?\? <Empty/);
});

test('a store build carries no widget unless asked, keeps no phone backup of the account, and sends the Firebase files', () => {
  const app = JSON.parse(read('app.json')).expo, require = createRequire(import.meta.url), make = require('../app.config.js') as (a: { config: object }) => { plugins: unknown[]; extra: { flags: { widget: boolean } } };
  delete process.env.PB_WIDGET;
  assert.equal(make({ config: app }).extra.flags.widget, false); assert.ok(!JSON.stringify(make({ config: app }).plugins).includes('Widget'));
  assert.equal(app.android.allowBackup, false);
  assert.equal(JSON.parse(read('eas.json')).cli.appVersionSource, 'remote');
  assert.ok(!/google-services|GoogleService/.test(read('.easignore')), 'the build server needs these two files');
});

test('a row in the team lists that names an Admin page opens it', () => {
  assert.deepEqual(placeOf('/admin/concierge'), { k: 'go', portal: 'admin', tab: 'overview', name: 'AdminConcierge' });
  assert.match(read('src/screens/staff/kit.tsx'), /const p = placeOf\(url\); if \(p\) go\(p\)/);
});
