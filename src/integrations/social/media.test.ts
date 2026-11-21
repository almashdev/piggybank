import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkMedia, mp4Seconds, signMediaToken, verifyMediaToken, type MediaLimits } from './media.ts';

const LIM: MediaLimits = { imageBytes: 1000, videoBytes: 5000, videoSecs: 90 };
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const box = (name: string, body: number[]) => [...be32(body.length + 8), ...[...name].map((c) => c.charCodeAt(0)), ...body];
/** A minimal MP4: ftyp, then moov with a version 0 movie header of the given length. */
function mp4(secs: number, brand = 'isom'): Uint8Array {
  const mvhd = box('mvhd', [0, 0, 0, 0, ...be32(0), ...be32(0), ...be32(1000), ...be32(secs * 1000), ...new Array(80).fill(0)]);
  return Uint8Array.from([...box('ftyp', [...[...brand].map((c) => c.charCodeAt(0)), 0, 0, 0, 0]), ...box('moov', mvhd), ...box('mdat', [1, 2, 3])]);
}
const jpg = (n: number) => Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, ...new Array(n).fill(0)]);
const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);

test('the type comes from the bytes: JPEG, PNG and MP4 pass, a renamed file does not', () => {
  assert.deepEqual(checkMedia(jpg(10), LIM), { ok: true, kind: 'image', ext: 'jpg', contentType: 'image/jpeg', secs: null });
  const pr = checkMedia(png, LIM); assert.ok(pr.ok && pr.ext === 'png');
  const v = checkMedia(mp4(30), LIM);
  assert.ok(v.ok && v.kind === 'video' && v.ext === 'mp4' && v.secs === 30);
  for (const bad of [new TextEncoder().encode('<script>alert(1)</script> .jpg'), new TextEncoder().encode('%PDF-1.7 file.mp4'), Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0, 0, 0, 0, 0])]) {
    const r = checkMedia(bad, LIM); assert.ok(!r.ok && /JPEG or PNG image, or an MP4/.test(r.message));
  }
  assert.ok(!checkMedia(mp4(10, 'qt  '), LIM).ok);
});
test('size and length are capped, with messages a person can act on', () => {
  const big = checkMedia(jpg(2000), LIM); assert.ok(!big.ok && /larger than/.test(big.message));
  const long = checkMedia(mp4(120), LIM); assert.ok(!long.ok && /120 seconds long.*90 seconds/.test(long.message));
  assert.ok(!checkMedia(new Uint8Array(0), LIM).ok);
  const huge = new Uint8Array(6000); huge.set(mp4(10)); assert.ok(!checkMedia(huge, LIM).ok);
});
test('a video with no readable length is refused, never guessed', () => {
  const noMoov = Uint8Array.from([...box('ftyp', [...'isom'].map((c) => c.charCodeAt(0)).concat([0, 0, 0, 0])), ...box('mdat', [1, 2, 3])]);
  assert.equal(mp4Seconds(noMoov), null);
  const r = checkMedia(noMoov, LIM); assert.ok(!r.ok && /length of the video/.test(r.message));
});
const KEY = 'social/2026/11/0b1c2d3e-0000-4000-8000-0123456789ab.mp4';
test('a signed link names one file and expires', () => {
  const t = signMediaToken('s'.repeat(32), KEY, 900, 1_700_000_000_000);
  assert.equal(verifyMediaToken('s'.repeat(32), t, 1_700_000_000_000 + 899_000), KEY);
  assert.equal(verifyMediaToken('s'.repeat(32), t, 1_700_000_000_000 + 901_000), null);
});
test('a link with another secret, another file or a changed time is refused', () => {
  const t = signMediaToken('s'.repeat(32), KEY, 900, 1_700_000_000_000), [k, e, m] = t.split('.');
  assert.equal(verifyMediaToken('x'.repeat(32), t, 1_700_000_000_000), null);
  const other = Buffer.from('social/2026/11/ffffffff-0000-4000-8000-0123456789ab.mp4').toString('base64url');
  assert.equal(verifyMediaToken('s'.repeat(32), `${other}.${e}.${m}`, 1_700_000_000_000), null);
  assert.equal(verifyMediaToken('s'.repeat(32), `${k}.${Number(e) + 5000}.${m}`, 1_700_000_000_000), null);
  assert.equal(verifyMediaToken('s'.repeat(32), 'garbage', 1_700_000_000_000), null);
  const evil = signMediaToken('s'.repeat(32), '../../etc/passwd.mp4', 900, 1_700_000_000_000);
  assert.equal(verifyMediaToken('s'.repeat(32), evil, 1_700_000_000_000), null);
});
test('the life of a link is kept between one minute and one hour', () => {
  const now = 1_700_000_000_000;
  assert.equal(Number(signMediaToken('s'.repeat(32), KEY, 1, now).split('.')[1]) - now / 1000, 60);
  assert.equal(Number(signMediaToken('s'.repeat(32), KEY, 99999, now).split('.')[1]) - now / 1000, 3600);
});
