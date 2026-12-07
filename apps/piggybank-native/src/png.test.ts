import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { base64, encodePng, inkCount, rasterize, signatureDataUrl, SIG_H, SIG_W } from './png.ts';

test('base64 matches node', () => { for (const s of ['', 'a', 'ab', 'abc', 'abcd']) assert.equal(base64(Buffer.from(s)), Buffer.from(s).toString('base64')); });
test('the PNG decodes and keeps the pixels', () => {
  const px = rasterize([[{ x: 10, y: 10 }, { x: 200, y: 60 }]]);
  const png = Buffer.from(encodePng(px));
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  const idat = png.subarray(png.indexOf('IDAT') + 4, png.indexOf('IEND') - 8);
  const raw = inflateSync(idat);
  assert.equal(raw.length, (SIG_W + 1) * SIG_H);
  assert.equal(raw[(SIG_W + 1) * 10 + 1 + 10], 17);
  assert.equal(png.readUInt32BE(16), SIG_W);
});
test('the data URL fits the database rule and an empty drawing is refused', () => {
  const u = signatureDataUrl([[{ x: 5, y: 80 }, { x: 150, y: 10 }, { x: 290, y: 80 }]])!;
  assert.match(u, /^data:image\/png;base64,[A-Za-z0-9+/=]+$/);
  assert.ok(u.length >= 200 && u.length <= 140000);
  assert.equal(signatureDataUrl([]), null);
  assert.ok(inkCount(rasterize([[{ x: 5, y: 5 }]])) < 40);
});
