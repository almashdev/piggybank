#!/usr/bin/env node
// Pictures of the real app on one Simulator, in every shape of the phone (.github/workflows/apps-native-shots.yml):
//   node ios.mjs --kind duo|iphone|ipad --app <App.app> --out <folder> [--all]
// Opens each link of screens.json in the sample build (PB_DEMO=1), so no server and no account is used. `--all` takes every
// screen in each main shape, otherwise the first ten. Apple's simctl cannot fold or turn a phone: duoctl (DUOCTL) does that for
// the iPhone Duo. The run fails when the app stopped, a fold was refused or a picture is missing; result.json says which.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? null : process.argv[i + 1]; };
const kind = arg('kind'), app = arg('app'), out = arg('out'), BUNDLE = 'cards.piggybank.app', SCHEME = 'piggybank';
if (!['duo', 'iphone', 'ipad'].includes(kind) || !app || !out) { console.error('usage: see the top of this file'); process.exit(2); }
const every = JSON.parse(readFileSync(join(import.meta.dirname, 'screens.json'), 'utf8')), main = every.slice(0, 10), few = every.slice(0, 5);
const screens = process.argv.includes('--all') ? every : main;
mkdirSync(out, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (cmd, args, o = {}) => execFileSync(cmd, args, { encoding: 'utf8', timeout: 180_000, stdio: ['ignore', 'pipe', 'pipe'], ...o });
const sim = (...a) => sh('xcrun', ['simctl', ...a]);
const result = { kind, pictures: [], faults: [] };
const say = (m) => console.log(`${new Date().toISOString().slice(11, 19)} ${m}`);
const why = (e) => String(e.stderr || e.message).trim().slice(0, 300);
const fault = (m) => { result.faults.push(m); console.log(`::error::${kind}: ${m}`); };

/** A device of the newest iOS on this Mac, made when the Mac does not have it yet. */
function device() {
  const want = { duo: /iPhone-Duo$/, iphone: /iPhone-\d+-Pro$/, ipad: /iPad-Pro-13-inch/ }[kind];
  const newest = (a, b) => b.localeCompare(a, 'en', { numeric: true });
  const have = Object.entries(JSON.parse(sim('list', 'devices', 'available', '-j')).devices).flatMap(([rt, ds]) => ds.map((d) => ({ ...d, rt }))).filter((d) => want.test(d.deviceTypeIdentifier));
  have.sort((a, b) => newest(a.rt, b.rt) || newest(a.deviceTypeIdentifier, b.deviceTypeIdentifier));
  if (have[0]) return have[0].udid;
  const runtime = JSON.parse(sim('list', 'runtimes', '-j')).runtimes.filter((r) => r.isAvailable && r.platform === 'iOS').sort((a, b) => newest(a.version, b.version))[0];
  const type = JSON.parse(sim('list', 'devicetypes', '-j')).devicetypes.map((t) => t.identifier).filter((t) => want.test(t)).sort(newest)[0];
  if (!runtime || !type) throw new Error(`this Mac has no ${kind} Simulator (the iPhone Duo needs Xcode 27.1 or newer)`);
  return sim('create', `shots-${kind}`, type, runtime.identifier).trim();
}

const id = device();
const duo = (...a) => sh('python3', [process.env.DUOCTL, '-d', id, ...a.map(String)]);
const running = () => (spawnSync('xcrun', ['simctl', 'spawn', id, 'launchctl', 'list'], { encoding: 'utf8', timeout: 60_000 }).stdout ?? '').includes(BUNDLE);
async function launch() { sim('launch', '--terminate-running-process', id, BUNDLE); await sleep(9000); }
async function picture(name) {
  const file = join(out, `${name}.png`);
  try {
    if (kind === 'duo') duo('screenshot', file); else sim('io', id, 'screenshot', file);
    const size = sh('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file]).match(/\d+$/gm).join('x'), alive = running();
    result.pictures.push({ name, size, alive });
    say(`${name} ${size}${alive ? '' : ' APP NOT RUNNING'}`);
    if (!alive) { fault(`the app was not running at ${name}`); await launch(); }
  } catch (e) { fault(`no picture of ${name}: ${why(e)}`); }
}
async function open(path) { sim('openurl', id, `${SCHEME}://${path}`); await sleep(3000); }
async function tour(shape, list) { for (const s of list) { try { await open(s.path); } catch (e) { fault(`${s.name} did not open: ${why(e)}`); continue; } await picture(`${shape}-${s.name}`); } }
async function step(name, run) { say(`== ${name}`); try { await run(); } catch (e) { fault(`${name}: ${why(e)}`); } }
const text = async (size) => { sim('ui', id, 'content_size', size); await sleep(1500); };

say(`device ${id}`);
sim('boot', id);
sh('xcrun', ['simctl', 'bootstatus', id, '-b'], { timeout: 900_000 });
// a Simulator's first start keeps a small Mac busy for minutes, and an app opened then looks stuck
for (let i = 0; i < 40 && Number(sh('sysctl', ['-n', 'vm.loadavg']).match(/[\d.]+/)[0]) > 20; i++) await sleep(15_000);
sim('install', id, app);
// without this the first link shows "Open in PiggyBank?" over every picture
spawnSync('xcrun', ['simctl', 'spawn', id, 'defaults', 'write', 'com.apple.launchservices.schemeapproval', `com.apple.CoreSimulator.CoreSimulatorBridge-->${SCHEME}`, BUNDLE]);
sim('status_bar', id, 'override', '--time', '9:41', '--batteryState', 'charged', '--batteryLevel', '100');
await step('a link that starts the app', async () => { spawnSync('xcrun', ['simctl', 'terminate', id, BUNDLE]); await open('account/topup'); await sleep(8000); await picture('started-by-a-link'); });

if (kind === 'duo') {
  await step('folded', async () => { duo('close'); await sleep(2000); await tour('folded', screens); });
  await step('a list moved with a finger, then opened and closed', async () => {
    await open('account/transactions'); duo('swipe', 200, 520, 200, 160); await sleep(1500); await picture('folded-scrolled');
    duo('open', '--duration', 1); await sleep(2500); await picture('opened-same-place');
    duo('close', '--duration', 1); await sleep(2500); await picture('closed-same-place');
  });
  await step('open, wide', async () => { duo('open'); duo('rotate', 'landscape'); await sleep(1500); await tour('open-wide', screens); });
  await step('half open', async () => { duo('half', '--duration', 1); await sleep(2000); await tour('half', few); duo('open'); await sleep(1500); });
  await step('open, tall', async () => { duo('rotate', 'portrait'); await sleep(1500); await tour('open-tall', main); });
  await step('large text', async () => { await text('accessibility-large'); await tour('open-tall-large-text', few); duo('close'); await sleep(2000); await tour('folded-large-text', few); await text('large'); });
} else {
  await tour('tall', screens);
  await step('large text', async () => { await text('accessibility-large'); await tour('tall-large-text', few); await text('large'); });
}
writeFileSync(join(out, 'result.json'), JSON.stringify(result, null, 1));
say(`${result.pictures.length} pictures, ${result.faults.length} faults`);
process.exit(result.faults.length ? 1 : 0);
