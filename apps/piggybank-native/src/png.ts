// A drawn signature as a PNG data URL, built in plain TypeScript (no canvas on a phone). The site's pad sends a PNG in
// the field `drawn`; the database accepts data:image/png;base64 of 200 to 140000 characters.
export type Pt = { x: number; y: number };
export const SIG_W = 300, SIG_H = 90;

/** Paint the strokes (lists of points, in 0..SIG_W by 0..SIG_H) as dark ink on white, one grey byte per pixel. */
export function rasterize(strokes: Pt[][], w = SIG_W, h = SIG_H, r = 1.6): Uint8Array {
  const px = new Uint8Array(w * h).fill(255);
  const dot = (cx: number, cy: number) => {
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(h - 1, Math.ceil(cy + r)); y++)
      for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(w - 1, Math.ceil(cx + r)); x++)
        if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) px[y * w + x] = 17;
  };
  for (const s of strokes) {
    if (s.length === 1) dot(s[0]!.x, s[0]!.y);
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1]!, b = s[i]!, n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)));
      for (let k = 0; k <= n; k++) dot(a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n);
    }
  }
  return px;
}
/** How many pixels carry ink: an empty or near empty drawing is not a signature. */
export const inkCount = (px: Uint8Array): number => px.reduce((n, v) => n + (v < 128 ? 1 : 0), 0);

let table: Uint32Array | null = null;
function crc32(b: Uint8Array): number {
  if (!table) { table = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; } }
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function adler32(b: Uint8Array): number {
  let a = 1, s = 0;
  for (let i = 0; i < b.length; i++) { a = (a + b[i]!) % 65521; s = (s + a) % 65521; }
  return ((s << 16) | a) >>> 0;
}
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
function chunk(type: string, data: Uint8Array): Uint8Array {
  const t = Uint8Array.from(type, (c) => c.charCodeAt(0));
  const body = new Uint8Array(t.length + data.length); body.set(t); body.set(data, t.length);
  const out = new Uint8Array(8 + data.length + 4);
  out.set(u32(data.length)); out.set(t, 4); out.set(data, 8); out.set(u32(crc32(body)), 8 + data.length);
  return out;
}
/** An 8 bit grey PNG; the image data is stored in uncompressed deflate blocks (small drawings, no library needed). */
export function encodePng(px: Uint8Array, w = SIG_W, h = SIG_H): Uint8Array {
  const raw = new Uint8Array((w + 1) * h);
  for (let y = 0; y < h; y++) raw.set(px.subarray(y * w, (y + 1) * w), y * (w + 1) + 1);
  const blocks = Math.ceil(raw.length / 65535);
  const z = new Uint8Array(2 + raw.length + blocks * 5 + 4);
  z[0] = 0x78; z[1] = 0x01;
  let o = 2;
  for (let i = 0; i < blocks; i++) {
    const part = raw.subarray(i * 65535, (i + 1) * 65535), last = i === blocks - 1 ? 1 : 0;
    z[o++] = last; z[o++] = part.length & 255; z[o++] = part.length >>> 8; z[o++] = ~part.length & 255; z[o++] = (~part.length >>> 8) & 255;
    z.set(part, o); o += part.length;
  }
  z.set(u32(adler32(raw)), o);
  const ihdr = new Uint8Array([...u32(w), ...u32(h), 8, 0, 0, 0, 0]);
  const parts = [Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', z), chunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0; for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function base64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i]! << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    s += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + (i + 1 < b.length ? B64[(n >> 6) & 63]! : '=') + (i + 2 < b.length ? B64[n & 63]! : '=');
  }
  return s;
}
/** The data URL the door's `drawn` field takes, or null when there is too little ink. */
export function signatureDataUrl(strokes: Pt[][]): string | null {
  const px = rasterize(strokes);
  if (inkCount(px) < 40) return null;
  return `data:image/png;base64,${base64(encodePng(px))}`;
}
