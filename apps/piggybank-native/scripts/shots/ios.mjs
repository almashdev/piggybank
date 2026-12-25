#!/usr/bin/env node
// Pictures of the real app on one Simulator, in every shape of the phone (.github/workflows/apps-native-shots.yml):
//   node ios.mjs --kind duo|iphone|ipad --app <App.app> --out <folder> [--all]
// Opens each link of screens.json in the sample build (PB_DEMO=1), so no server and no account is used. `--all` takes every
// screen in each main shape, otherwise the first ten. Apple's simctl cannot fold or turn a phone: duoctl (DUOCTL) does that for
// the iPhone Duo. The run fails when the app stopped, a fold was refused or a picture is missing; result.json says which.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { start, sleep, why, KINDS } from '../sim/device.mjs';

const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? null : process.argv[i + 1]; };
const kind = arg('kind'), app = arg('app'), out = arg('out');
if (!KINDS.includes(kind) || !app || !out) { console.error('usage: see the top of this file'); process.exit(2); }
const every = JSON.parse(readFileSync(join(import.meta.dirname, 'screens.json'), 'utf8')), main = every.slice(0, 10), few = every.slice(0, 5);
const screens = process.argv.includes('--all') ? every : main;
const d = await start({ kind, app, out }), { duo, open, picture, step } = d;
async function tour(shape, list) { for (const s of list) { try { await open(s.path); } catch (e) { d.fault(`${s.name} did not open: ${why(e)}`); continue; } await picture(`${shape}-${s.name}`); } }
const text = async (size) => { d.sim('ui', d.id, 'content_size', size); await sleep(1500); };

await step('a link that starts the app', async () => { d.stop(); await open('account/topup'); await sleep(8000); await picture('started-by-a-link'); });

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
d.finish();
