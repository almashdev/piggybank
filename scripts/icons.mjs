// Draws every icon file of the site from the one pig (src/components/pig-paths.ts). Run after the pig changes:
//   node --experimental-strip-types scripts/icons.mjs
import { writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { pigSvg } from '../src/app/og/card-svg.ts';

const INK = '#0b0b10', out = (f) => new URL(`../public/${f}`, import.meta.url);
const png = (svg, size) => sharp(Buffer.from(svg), { density: 300 }).resize(size, size).png({ compressionLevel: 9, palette: true }).toBuffer();
writeFileSync(out('icon.svg'), `${pigSvg(64, { ground: INK })}\n`);
writeFileSync(out('icon-192.png'), await png(pigSvg(192, { ground: INK }), 192));
writeFileSync(out('icon-512.png'), await png(pigSvg(512, { ground: INK }), 512));
// a phone cuts these to its own shape: a square ground, and the pig inside the safe circle
writeFileSync(out('icon-maskable-512.png'), await png(pigSvg(512, { ground: INK, radius: 0, scale: 0.62 }), 512));
writeFileSync(out('apple-touch-icon.png'), await png(pigSvg(180, { ground: INK, radius: 0, scale: 0.72 }), 180));
// favicon.ico: 16, 32 and 48 pixels, each a PNG inside the ICO container
const imgs = await Promise.all([16, 32, 48].map(async (s) => [s, await png(pigSvg(s, { ground: INK, radius: 36, scale: 0.92 }), s)]));
const head = Buffer.alloc(6 + 16 * imgs.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(imgs.length, 4);
let at = head.length;
imgs.forEach(([s, b], i) => { const o = 6 + 16 * i; head.writeUInt8(s, o); head.writeUInt8(s, o + 1); head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(b.length, o + 8); head.writeUInt32LE(at, o + 12); at += b.length; });
writeFileSync(out('favicon.ico'), Buffer.concat([head, ...imgs.map(([, b]) => b)]));
