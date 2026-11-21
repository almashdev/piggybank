// Social media files (CARD_SPEC 7.1): what a file really is (read from its bytes, never from its name or the type the
// browser claims), its size and length against the caps, and the short-lived signed link the platforms pull it from.
// No imports from the app: the upload route, the publish job, the public link route and the unit tests all use it.
import { createHmac, timingSafeEqual } from 'node:crypto';

export interface MediaLimits { imageBytes: number; videoBytes: number; videoSecs: number }
export type MediaKind = 'image' | 'video';
export type MediaCheck = { ok: true; kind: MediaKind; ext: 'jpg' | 'png' | 'mp4'; contentType: string; secs: number | null } | { ok: false; message: string };

const BRANDS = new Set(['isom', 'iso2', 'iso4', 'iso5', 'iso6', 'mp41', 'mp42', 'avc1', 'M4V ', 'dash']);
const u32 = (b: Uint8Array, o: number) => (((b[o]! << 24) >>> 0) + (b[o + 1]! << 16) + (b[o + 2]! << 8) + b[o + 3]!) >>> 0;
const tag = (b: Uint8Array, o: number) => String.fromCharCode(b[o]!, b[o + 1]!, b[o + 2]!, b[o + 3]!);

/** Top-level and moov-level boxes of an MP4: the length in seconds from the movie header, or null when it cannot be read. */
export function mp4Seconds(b: Uint8Array): number | null {
  const find = (from: number, to: number, name: string): [number, number] | null => {
    let o = from;
    while (o + 8 <= to) {
      let size = u32(b, o), head = 8;
      if (size === 1) { if (o + 16 > to) return null; size = u32(b, o + 12) + u32(b, o + 8) * 4294967296; head = 16; } else if (size === 0) size = to - o;
      if (size < head || o + size > to) return null;
      if (tag(b, o + 4) === name) return [o + head, o + size];
      o += size;
    }
    return null;
  };
  const moov = find(0, b.length, 'moov'), mvhd = moov && find(moov[0], moov[1], 'mvhd');
  if (!mvhd) return null;
  const p = mvhd[0], v = b[p];
  if (v === 0 && p + 20 <= mvhd[1]) { const ts = u32(b, p + 12), d = u32(b, p + 16); return ts > 0 ? d / ts : null; }
  if (v === 1 && p + 32 <= mvhd[1]) { const ts = u32(b, p + 20), d = u32(b, p + 24) * 4294967296 + u32(b, p + 28); return ts > 0 ? d / ts : null; }
  return null;
}

/** An image (JPEG or PNG) or a video (MP4) from its own bytes, inside the caps. The messages are for the person uploading. */
export function checkMedia(b: Uint8Array, lim: MediaLimits): MediaCheck {
  if (b.length === 0) return { ok: false, message: 'The file is empty.' };
  const mb = (n: number) => `${Math.round(n / 1048576)} MB`;
  const jpg = b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const png = b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a;
  if (jpg || png) {
    if (b.length > lim.imageBytes) return { ok: false, message: `The image is larger than ${mb(lim.imageBytes)}.` };
    return { ok: true, kind: 'image', ext: jpg ? 'jpg' : 'png', contentType: jpg ? 'image/jpeg' : 'image/png', secs: null };
  }
  if (b.length >= 12 && tag(b, 4) === 'ftyp') {
    if (!BRANDS.has(tag(b, 8))) return { ok: false, message: 'Upload the video as an MP4 file.' };
    if (b.length > lim.videoBytes) return { ok: false, message: `The video is larger than ${mb(lim.videoBytes)}.` };
    const s = mp4Seconds(b);
    if (s === null) return { ok: false, message: 'The length of the video cannot be read. Export it again as a standard MP4.' };
    if (s > lim.videoSecs) return { ok: false, message: `The video is ${Math.ceil(s)} seconds long. The longest allowed is ${lim.videoSecs} seconds.` };
    return { ok: true, kind: 'video', ext: 'mp4', contentType: 'video/mp4', secs: Math.round(s * 10) / 10 };
  }
  return { ok: false, message: 'Upload a JPEG or PNG image, or an MP4 video.' };
}

// ---------------------------------------------------------------- the signed link
// <token> = base64url(key).<expiry seconds>.<hmac>. The platforms fetch it without signing in, so the link is the
// permission: it names one file, stops working after the time to live and cannot be turned into another file's link.
const b64 = (s: string) => Buffer.from(s).toString('base64url');
const mac = (secret: string, key: string, exp: number) => createHmac('sha256', secret).update(`social-media:${key}:${exp}`).digest('base64url');

export function signMediaToken(secret: string, key: string, ttlSecs: number, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + Math.min(Math.max(ttlSecs, 60), 3600);
  return `${b64(key)}.${exp}.${mac(secret, key, exp)}`;
}
/** The storage key a valid, unexpired token names, otherwise null. */
export function verifyMediaToken(secret: string, token: string, now = Date.now()): string | null {
  const m = /^([A-Za-z0-9_-]{10,200})\.([0-9]{10})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!m) return null;
  const key = Buffer.from(m[1]!, 'base64url').toString('utf8'), exp = Number(m[2]);
  if (!/^social\/[0-9]{4}\/[0-9]{2}\/[0-9a-f-]{36}\.(jpg|png|mp4)$/.test(key) || exp * 1000 < now) return null;
  const want = Buffer.from(mac(secret, key, exp)), got = Buffer.from(m[3]!);
  return want.length === got.length && timingSafeEqual(want, got) ? key : null;
}
