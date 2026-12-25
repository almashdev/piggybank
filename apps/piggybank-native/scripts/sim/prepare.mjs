#!/usr/bin/env node
// Points this copy of the app at the demo stack of the same machine, before a build for the Simulator. Only on a build machine:
//   node scripts/sim/prepare.mjs [--api http://127.0.0.1:3131] [--people http://127.0.0.1:3133]
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const APP = join(import.meta.dirname, '../..'), read = (f) => JSON.parse(readFileSync(join(APP, f), 'utf8')), write = (f, j) => writeFileSync(join(APP, f), `${JSON.stringify(j, null, 2)}\n`);
if (process.env.EAS_BUILD || !(process.env.CI || process.argv.includes('--here'))) { console.error('This changes app.json and package.json: only for a build machine (or a throwaway copy, with --here), never for a store build.'); process.exit(2); }
const app = read('app.json'), pkg = read('package.json');
app.expo.extra = { ...app.expo.extra, apiBase: `${arg('api', 'http://127.0.0.1:3131')}/api/m/v1`, people: arg('people', 'http://127.0.0.1:3133') };
app.expo.ios.infoPlist = { ...app.expo.ios.infoPlist, NSAppTransportSecurity: { NSAllowsLocalNetworking: true } };
pkg.main = 'scripts/sim/index.tsx';
write('app.json', app); write('package.json', pkg);
