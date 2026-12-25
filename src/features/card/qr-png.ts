// A QR code as a PNG, for chats that show pictures only. Black on white with the quiet zone scanners need; one bit a pixel.
import { crc32, deflateSync } from 'node:zlib';
import QRCode from 'qrcode-generator';

const chunk = (type: string, data: Buffer): Buffer => {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]), len = Buffer.alloc(4), crc = Buffer.alloc(4);
  len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};
export function qrPng(text: string, cell = 10, quiet = 4): Uint8Array {
  const q = QRCode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(), size = (n + quiet * 2) * cell, stride = 1 + Math.ceil(size / 8), px = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const r = Math.floor(y / cell) - quiet, c = Math.floor(x / cell) - quiet, dark = r >= 0 && c >= 0 && r < n && c < n && q.isDark(r, c);
    if (!dark) px[y * stride + 1 + (x >> 3)]! |= 0x80 >> (x & 7);
  }
  const head = Buffer.alloc(13); head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head[8] = 1;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', deflateSync(px, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
