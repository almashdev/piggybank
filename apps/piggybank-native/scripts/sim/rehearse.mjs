#!/usr/bin/env node
// Rehearses look.mjs on a machine without a Simulator: the same script, the same demo stack and the same app, but the app is its web
// render (../render/build.sh, then prepare.mjs --here in that copy) and Apple's tools are stand-ins that move a browser. It proves the
// roads, the names that are pressed and the sign-ins before a Mac is asked. It says nothing about how iOS itself draws the app.
//   node scripts/sim/rehearse.mjs --dist <web render>/dist --people http://127.0.0.1:3133 --kind iphone --out <folder> [--only admin]
import { spawn } from 'node:child_process';
import { chmodSync, createReadStream, existsSync, mkdtempSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, normalize } from 'node:path';

const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? null : process.argv[i + 1]; };
const { chromium } = createRequire(join(import.meta.dirname, '../../../../'))('playwright');
const kind = arg('kind') ?? 'iphone', dist = arg('dist'), DEVICE = { iphone: 'iPhone-18-Pro', ipad: 'iPad-Pro-13-inch-M5', duo: 'iPhone-Duo' }[kind];
// width, height, and the edges the phone keeps: top, right, bottom, left
const SHAPES = { iphone: [402, 874, 62, 0, 34, 0], ipad: [1032, 1376, 24, 0, 20, 0], folded: [466, 678, 0, 84, 34, 0], wide: [951, 669, 0, 84, 34, 0], tall: [669, 951, 82, 0, 34, 0], side: [678, 466, 0, 84, 21, 0] };
const exe = process.env.PB_CHROMIUM, b = await chromium.launch({ ...(exe ? { executablePath: exe } : {}), args: ['--no-sandbox', '--disable-web-security'] });
const cx = await b.newContext({ hasTouch: true, colorScheme: 'dark', reducedMotion: 'reduce' }), page = await cx.newPage(), cdp = await cx.newCDPSession(page);
page.on('filechooser', (f) => f.setFiles(join(import.meta.dirname, '../../assets/icon.png')));
await page.route((u) => u.hostname !== '127.0.0.1', (r) => r.abort());   // nothing leaves this machine
let turned = true, open = false;   // upright, as the phone starts
async function shape(name) { const [width, height, top, right, bottom, left] = SHAPES[name]; await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, right, bottom, left } }); await page.setViewportSize({ width, height }); }
await shape(kind === 'duo' ? 'folded' : kind);

const files = createServer((q, r) => { let f = join(dist, normalize(q.url.split('?')[0])); if (!existsSync(f) || statSync(f).isDirectory()) f = join(dist, 'index.html'); r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); createReadStream(f).pipe(r); });
await new Promise((ok) => files.listen(0, '127.0.0.1', ok)); const APP = `http://127.0.0.1:${files.address().port}/`;

/** The page as AXe tells it: names, kinds and frames of what can be seen. */
const tree = () => page.evaluate(() => {
  const out = [], kinds = { INPUT: 'TextField', TEXTAREA: 'TextArea' };
  for (const e of document.querySelectorAll('[aria-label],[role],input,textarea,div[dir],span,h1,h2')) {
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; if (!r.width || !r.height || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const at = document.elementFromPoint(x, y); if (x > 0 && y > 0 && x < innerWidth && y < innerHeight && !(at && (at.contains(e) || e.contains(at)))) continue;
    const press = e.matches('button,[role=button],[role=link],[role=tab],[role=radio],[role=switch]'), label = e.getAttribute('aria-label') ?? (press || e.matches('div[dir],span,h1,h2') ? e.textContent.trim() : ''); if (!label) continue;
    out.push({ AXLabel: label, AXValue: e.value ?? null, enabled: e.getAttribute('aria-disabled') !== 'true', type: kinds[e.tagName] ?? (press ? 'Button' : 'StaticText'), role: '', frame: { x: r.left, y: r.top, width: r.width, height: r.height }, children: [] });
  }
  return JSON.stringify([{ type: 'Application', AXLabel: 'PiggyBank', frame: { x: 0, y: 0, width: innerWidth, height: innerHeight }, children: out }]);
});
const word = (a, n) => a[a.indexOf(n) + 1], num = (a, n) => Number(a[a.indexOf(n) + 1]), keys = (y) => y > page.viewportSize().height - 260 && page.evaluate(() => /INPUT|TEXTAREA/.test(document.activeElement?.tagName));   // the phone's keyboard lies there while somebody types
const tap = async (x, y) => ((await keys(y)) ? page.keyboard.type('h') : page.touchscreen.tap(x, y));
async function drag(x1, y1, x2, y2) { const t = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }); await t('touchStart', x1, y1); for (let i = 1; i <= 12; i++) { await t('touchMove', x1 + ((x2 - x1) * i) / 12, y1 + ((y2 - y1) * i) / 12); await page.waitForTimeout(16); } await t('touchEnd'); }
async function answer([cmd, ...a]) {
  if (cmd === 'sysctl') return '{ 1.0 }'; if (cmd === 'plutil') return '';
  if (cmd === 'sips') return `  pixelWidth: ${page.viewportSize().width}\n  pixelHeight: ${page.viewportSize().height}\n`;
  if (cmd === 'hand') return void await hand(JSON.parse(a.at(-1)), word(a, '--out'));
  if (cmd === 'axe') {
    if (a[0] === 'describe-ui') return tree();
    if (a[0] === 'tap') return void await tap(num(a, '-x'), num(a, '-y'));
    if (a[0] === 'swipe') return void await drag(num(a, '--start-x'), num(a, '--start-y'), num(a, '--end-x'), num(a, '--end-y'));
    if (a[0] === 'type') return void await page.keyboard.type(a[1]);
    if (a[0] === 'button') return '';
    if (a[0] === 'key' && a[1] === '40') return void await page.keyboard.press('Enter');
  }
  if (cmd === 'python3') {
    const [what, ...p] = a.slice(3);
    if (what === 'screenshot') return void await page.screenshot({ path: p[0] });
    if (what === 'tap') return void await tap(...p.map(Number)); if (what === 'swipe') return void await drag(...p.map(Number));
    if (what === 'close') open = false; else if (what === 'open') open = true; else if (what === 'rotate') turned = p[0] === 'portrait';
    return void await shape(!open ? (turned ? 'folded' : 'side') : turned ? 'tall' : 'wide');
  }
  if (cmd === 'xcrun') {
    const [, what, ...p] = a;
    if (what === 'list') return JSON.stringify({ devices: { 'com.apple.CoreSimulator.SimRuntime.iOS-26-5': [{ udid: 'REHEARSAL', deviceTypeIdentifier: `com.apple.CoreSimulator.SimDeviceType.${DEVICE}` }] } });
    if (what === 'launch') { await page.goto(APP); return void await page.waitForFunction(() => document.body.innerText.trim().length > 20, null, { timeout: 20_000 }); }
    if (what === 'openurl') return void await page.evaluate((u) => globalThis.__tap(u), p[1].replace('piggybank://', '/'));
    if (what === 'io' && p[1] === 'screenshot') return void await page.screenshot({ path: p[2] });
    if (what === 'spawn' && p[1] === 'launchctl') return 'UIKitApplication:cards.piggybank.app';
    if (['boot', 'shutdown', 'bootstatus', 'install', 'spawn', 'status_bar', 'ui', 'terminate', 'addmedia'].includes(what)) return '';
  }
  throw new Error(`no stand-in for ${cmd} ${a.join(' ')}`);
}
/** The steps of the kit's finger (sim-hand.mjs) that look.mjs uses. */
async function hand(steps, out) {
  for (const [what, label, text, name] of steps) {
    if (what === 'type') { const f = page.locator(`:is(input,textarea)[aria-label^="${label}"]`).last(); await f.scrollIntoViewIfNeeded(); await f.tap(); await page.screenshot({ path: join(out, `${name}-keyboard.png`) }); await page.keyboard.type(text); await page.screenshot({ path: join(out, `${name}-typed.png`) }); if (!(await f.inputValue()).includes(text)) throw new Error(`error: "${label}" has no words`); }
    else if (what === 'press' || what === 'tap') { const e = page.getByRole('button', { name: label, exact: true }).last(); await page.waitForTimeout(2000); await e.scrollIntoViewIfNeeded(); await e.tap(); await page.waitForTimeout(1500); }
    else if (what === 'see') await page.getByText(label).last().waitFor({ timeout: 60_000 });
    else if (what === 'shot') await page.screenshot({ path: join(out, `${label}.png`) });
    else if (what === 'photo') await page.waitForTimeout(1500);   // the file chooser answers by itself
    else throw new Error(`error: no stand-in for the finger's ${what}`);
  }
}
const tools = createServer(async (q, r) => { let t = ''; for await (const c of q) t += c; try { const said = (await answer(JSON.parse(t))) ?? ""; r.writeHead(200).end(said); } catch (e) { r.writeHead(500).end(e.message); } });
await new Promise((ok) => tools.listen(0, '127.0.0.1', ok));

const bin = mkdtempSync(join(tmpdir(), 'rehearse-'));
for (const n of ['xcrun', 'axe', 'sips', 'sysctl', 'python3', 'plutil', 'hand']) {
  writeFileSync(join(bin, n), `#!${process.execPath}
const a = process.argv.slice(2);
if (a[3] === 'recordVideo') { process.on('SIGINT', () => { require('fs').writeFileSync(a.at(-1), 'rehearsal'); process.exit(0); }); setInterval(() => {}, 1000); }
else fetch('http://127.0.0.1:${tools.address().port}', { method: 'POST', body: JSON.stringify(['${n}', ...a]) }).then(async (r) => { const t = await r.text(); if (r.ok) process.stdout.write(t); else { console.error(t); process.exitCode = 1; } });\n`);
  chmodSync(join(bin, n), 0o755);
}
const run = spawn(process.execPath, [join(import.meta.dirname, 'look.mjs'), '--kind', kind, '--app', 'web', '--people', arg('people'), '--out', arg('out'), ...(arg('only') ? ['--only', arg('only')] : [])], { stdio: 'inherit', env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, DUOCTL: 'duoctl', HAND: join(bin, 'hand') } });
run.on('exit', async (code) => { await b.close(); process.exit(code ?? 1); });
