#!/usr/bin/env node
// Builds src/features/growth/world.json: a dot map of the world, each dot given to one country, from the city list in the shared kit
// (GeoNames, CC BY 4.0). Run again only when that list changes: node scripts/world-dots.mjs
import { gunzipSync } from 'node:zlib';
import { readFileSync, writeFileSync } from 'node:fs';
const root = new URL('..', import.meta.url), W = 120, TOP = 78, BOTTOM = -56, H = Math.round((W * (TOP - BOTTOM)) / 360);
const rows = gunzipSync(readFileSync(new URL('node_modules/@almash/kit/data/world-places/cities.tsv.gz', root))).toString().split('\n').filter(Boolean).map((l) => l.split('\t'));
const cells = new Map(), biggest = new Map();
for (const r of rows) {
  const cc = r[1], lat = Number(r[5]), lng = Number(r[6]), pop = Number(r[7]) || 1;
  if (!/^[A-Z]{2}$/.test(cc) || !r[5] || lat > TOP || lat < BOTTOM) continue;
  const at = Math.min(H - 1, Math.floor(((TOP - lat) / (TOP - BOTTOM)) * H)) * W + Math.min(W - 1, Math.floor(((lng + 180) / 360) * W));
  const c = cells.get(at) ?? new Map(); c.set(cc, (c.get(cc) ?? 0) + pop); cells.set(at, c);
  if (pop > (biggest.get(cc)?.pop ?? 0)) biggest.set(cc, { pop, at });
}
const out = {};
for (const [at, c] of cells) { const cc = [...c].sort((a, b) => b[1] - a[1])[0][0]; (out[cc] ??= []).push(at); }
// a country too small to win a dot still shows where its largest city is, on top of its neighbour
for (const [cc, b] of biggest) out[cc] ??= [b.at];
const d = Object.fromEntries(Object.keys(out).sort().map((cc) => [cc, out[cc].sort((a, b) => a - b)]));
writeFileSync(new URL('src/features/growth/world.json', root), `${JSON.stringify({ w: W, h: H, d })}\n`);
console.log(Object.keys(d).length, 'countries', cells.size, 'dots');
