import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import QRCode from 'qrcode-generator';
import { lastMonths, monthName, typedAmount, typedDays, typedMonth } from './amount.ts';
import { accountPath, appLink, isAccountLink, signedLink } from './links.ts';
import { qrPng } from './qr-png.ts';
import { contrast, readLaunch, themeVars } from './tg-bridge.ts';

test('amounts as people type them', () => {
  for (const [t, n] of [['100', 100], ['$100', 100], ['1,000', 1000], ['100 usd', 100], ['250.5', 250.5], ['1.5k', 1500], ['US$ 20', 20], [' 75 dollars ', 75]] as const) assert.equal(typedAmount(t), n, t);
  for (const t of ['', '0', '-5', '1e9', '10,0', '100 btc', 'ten', '1.234', '5 6']) assert.equal(typedAmount(t), null, t);
});
test('whole days and months', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  assert.deepEqual(['5', '5 days', '0', '2.5', 'x'].map(typedDays), [5, 5, null, null, null]);
  assert.deepEqual(['2026-03', 'March 2026', '3/2026', 'mar', 'dec', '2027-01', '2026-13', 'soon'].map((t) => typedMonth(t, now)), ['2026-03', '2026-03', '2026-03', '2026-03', '2026-12', null, null, null]);
  assert.equal(typedMonth('december', new Date('2026-06-10T12:00:00Z')), '2025-12');
  assert.deepEqual(lastMonths(3, new Date('2027-01-05T12:00:00Z')), ['2027-01', '2026-12', '2026-11']);
  assert.equal(monthName('2026-03'), 'Mar 2026');
});
test('a link from Telegram opens only pages on the list', () => {
  const id = '11111111-2222-3333-4444-555555555555';
  for (const p of ['/account', `/account/transactions/${id}`, `/account/cards/${id}/reveal`, '/account/confirm?t=abc', '/account/statement?month=2026-11&format=pdf']) assert.equal(accountPath(p), p);
  for (const p of ['//evil.example.test', 'https://evil.example.test', '/admin', '/account/../admin', '/account/tg?t=1', '/account/sign-in', '/account/confirm?t=a?b=c', '/account?x=<b>', null]) assert.equal(accountPath(p), '/account', String(p));
  assert.equal(signedLink('https://x.test', 'ab', '/account/statement?month=2026-11&format=pdf'), 'https://x.test/account/tg?t=ab&to=/account/statement?month=2026-11%26format=pdf');
  assert.equal(new URL(signedLink('https://x.test', 'ab', '/account/statement?month=2026-11&format=pdf')).searchParams.get('to'), '/account/statement?month=2026-11&format=pdf');
  assert.equal(appLink('https://x.test', '/account/topup'), 'https://x.test/tg?to=/account/topup');
  assert.deepEqual(['/account/cards', '/account', '/account/tg?t=1', '/status'].map(isAccountLink), [true, true, false, false]);
});
test('the QR picture holds exactly the code, on white with a quiet border', () => {
  const text = 'TTESTADDRESS0000000000000000000001', png = Buffer.from(qrPng(text, 4)), q = QRCode(0, 'M');
  q.addData(text); q.make();
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  const size = png.readUInt32BE(16), len = png.readUInt32BE(33), px = inflateSync(png.subarray(41, 41 + len)), stride = 1 + Math.ceil(size / 8), n = q.getModuleCount();
  assert.equal(size, (n + 8) * 4);
  const dark = (x: number, y: number) => !(px[y * stride + 1 + (x >> 3)]! & (0x80 >> (x & 7)));
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) assert.equal(dark((c + 4) * 4 + 1, (r + 4) * 4 + 1), q.isDark(r, c));
  assert.ok(!dark(0, 0) && !dark(size - 1, size - 1));
});
test('Telegram colours are used when they read well, and left out when they do not', () => {
  const light = themeVars({ bg_color: '#ffffff', text_color: '#000000', hint_color: '#999999', secondary_bg_color: '#efeff3' })!;
  assert.equal(light.light, true);
  assert.equal(light.vars['--surface'], '#efeff3');
  assert.equal('--text-2' in light.vars, false, 'a pale grey hint would be hard to read');
  assert.equal(themeVars({ bg_color: '#17212b', text_color: '#f5f5f5' })!.light, false);
  assert.equal(themeVars({ bg_color: '#777777', text_color: '#888888' }), null);
  assert.equal(themeVars({}), null);
  assert.ok(contrast('#000000', '#ffffff') > 20.9);
});
test('launch data is read from the address, and colours only as colours', () => {
  const l = readLaunch(`#tgWebAppData=${encodeURIComponent('user=1&hash=2')}&tgWebAppPlatform=ios&tgWebAppThemeParams=${encodeURIComponent('{"bg_color":"#ffffff","text_color":"red;x:y"}')}`)!;
  assert.deepEqual(l, { data: 'user=1&hash=2', platform: 'ios', theme: { bg_color: '#ffffff' } });
  assert.equal(readLaunch(''), null);
});
