import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkUrl, fetchPublicPage, isPublicIp, readLink, UnsafeUrl } from './index.ts';

test('only public addresses pass', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '::1', '::', 'fc00::1', 'fd12::1', 'fe80::1', '::ffff:10.0.0.1', '::ffff:a00:1', '64:ff9b::a00:1', '2002:a00:1::', '2001:db8::1', '2001::1', 'nonsense']) assert.equal(isPublicIp(ip), false, ip);
  for (const ip of ['8.8.8.8', '172.32.0.1', '100.128.0.1', '2606:4700::1111', '2a00:1450:4001::1']) assert.equal(isPublicIp(ip), true, ip);
});
test('odd addresses are refused before anything is looked up', () => {
  for (const u of ['ftp://example.com/x', 'file:///etc/passwd', 'http://user:pw@example.com/', 'http://example.com:8080/', 'http://localhost/', 'http://2130706433/', 'http://0x7f.1/', 'http://[::1]/', 'http://db.internal/', 'http://169.254.169.254/latest', 'javascript:alert(1)', 'x'])
    assert.throws(() => checkUrl(u), UnsafeUrl, u);
  assert.equal(checkUrl('https://example.com/a?b=1').hostname, 'example.com');
});
test('a name that points inside is refused, and so is one public and one private answer', async () => {
  const request = async () => { throw new Error('must not be called'); };
  await assert.rejects(fetchPublicPage('https://example.com/', { resolve: async () => ['10.0.0.5'], request }), UnsafeUrl);
  await assert.rejects(fetchPublicPage('https://example.com/', { resolve: async () => ['8.8.8.8', '127.0.0.1'], request }), UnsafeUrl);
});
test('each redirect is checked again, and the checked address is the one used', async () => {
  const used: string[] = [];
  const resolve = async (h: string) => (h === 'inside.example.com' ? ['192.168.0.2'] : ['8.8.4.4']);
  const go = (to: string) => fetchPublicPage('https://example.com/', { resolve, request: async (u, ip) => { used.push(`${u.host} ${ip}`); return u.host === 'example.com' ? { status: 302, location: to, body: '' } : { status: 200, location: null, body: 'ok' }; } });
  await assert.rejects(go('http://127.0.0.1/admin'), UnsafeUrl);
  await assert.rejects(go('https://inside.example.com/'), UnsafeUrl);
  assert.equal((await go('https://www.example.com/')).status, 200);
  assert.ok(used.every((x) => x.endsWith(' 8.8.4.4')));
  await assert.rejects(fetchPublicPage('https://example.com/', { resolve, request: async () => ({ status: 301, location: 'https://example.com/', body: '' }) }), /keeps sending/);
});
test('what a look at the page means', () => {
  const p = (status: number, body: string) => readLink({ status, body, url: 'https://list.example.com/' }, 'piggybank.cards').state;
  assert.equal(p(200, '<a class="x" href="https://piggybank.cards/fees">card</a>'), 'ok');
  assert.equal(p(200, "<a href='https://www.piggybank.cards'>card</a>"), 'ok');
  assert.equal(p(200, 'piggybank.cards in words'), 'no_link');
  assert.equal(p(200, '<a href="https://piggybank.cards.evil.example/">x</a>'), 'no_link');
  assert.equal(p(404, ''), 'gone');
  assert.equal(p(503, ''), 'error');
  assert.match(readLink({ status: 200, body: '<a rel="nofollow" href="https://piggybank.cards/">x</a>', url: '' }, 'piggybank.cards').note, /not followed/);
});
test('a page made to keep the check busy is read in a moment', () => {
  const page = (body: string) => ({ status: 200, url: 'https://list.example.test/', body });
  const t = Date.now();
  assert.equal(readLink(page('<a '.repeat(500_000)), 'our.example.test').state, 'no_link');
  assert.equal(readLink(page('<a href="'.repeat(160_000)), 'our.example.test').state, 'no_link');
  assert.ok(Date.now() - t < 5000, `took ${Date.now() - t} ms`);
  assert.equal(readLink(page(`${'<a '.repeat(1000)}<a class="x" href="https://our.example.test/fees">us</a>`), 'our.example.test').state, 'ok');
});
