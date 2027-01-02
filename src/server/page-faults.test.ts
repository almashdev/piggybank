import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cspHeader, securityHeaders } from '@almash/kit/src/security/csp.ts';
import { nightPages, pageFaults, walkFaults, walkLinks } from './page-faults.ts';
import { allFailed, didWork } from './send-outcome.ts';

const site = ['https://site.example.test'];
const heads = (csp = cspHeader('abc', { turnstile: true })) => new Headers({ ...securityHeaders(), 'content-security-policy': csp });
const page = (extra = '') => `<html><head><script src="/_next/static/a.js" async="" nonce="abc"></script><script type="application/ld+json">{"a":1}</script><script src="https://challenges.cloudflare.com/turnstile/v0/api.js"></script></head><body><script nonce="abc">self.x=1</script>${extra}</body></html>`;

test('our own page has no fault', () => assert.deepEqual(pageFaults(page(), heads(), site, true), []));
test('a script from elsewhere, or one without our mark, is named', () => {
  assert.deepEqual(pageFaults(page('<script defer src="https://evil.example.test/x.js"></script>'), heads(), site, true), ['a script from https://evil.example.test is not on the list']);
  assert.deepEqual(pageFaults(page('<script>steal()</script>'), heads(), site, true), ['a script in the page is not ours']);
  assert.deepEqual(pageFaults(page(), heads(cspHeader('abc')), site, false), ['a script from https://challenges.cloudflare.com is not on the list']);
});
test('a header that is gone or changed is named', () => {
  const h = heads(); h.delete('x-frame-options'); h.set('strict-transport-security', 'max-age=0');
  assert.deepEqual(pageFaults(page(), h, site, true), ['the header Strict-Transport-Security changed', 'the header X-Frame-Options is gone']);
  assert.ok(pageFaults(page(), heads(cspHeader('abc', { turnstile: true }).replace("script-src 'self'", "script-src 'self' 'unsafe-inline' https://x.example.test")), site, true)[0]!.includes('https://x.example.test'));
  const none = heads(); none.delete('content-security-policy');
  assert.ok(pageFaults(page(), none, site, true).includes('the content security policy is gone'));
});
test('a job whose every send failed says why; one bad address, or an empty queue, is no fault', () => {
  assert.throws(() => allFailed('Email', [{ ok: false, error: 'ses: not signed' }, { ok: false, own: true }]), /none of 2 went out\. ses: not signed/);
  allFailed('Email', []); allFailed('Email', [{ ok: false, own: true }]); allFailed('Email', [{ ok: false, error: 'x' }, { ok: true }]);
  assert.deepEqual([didWork(3), didWork(0), didWork({ n: 1 }), didWork(undefined)], [3, 0, null, null]);
});

const at = (html: string, x: { status?: number; ms?: number; robots?: string } = {}) => ({ status: x.status ?? 200, html, ms: x.ms ?? 100, headers: new Headers(x.robots ? { 'x-robots-tag': x.robots } : {}) });
const good = '<html><head><title>Fees</title></head><body><h1 class="a">Fees</h1><h2>More</h2></body></html>';
test('the night walk: a good page has no fault, each fault is named', () => {
  const kinds = (p: ReturnType<typeof at>, closed = false) => walkFaults(p, 3000, closed).map((f) => `${f.kind}: ${f.detail}`);
  assert.deepEqual(kinds(at(good)), []);
  assert.deepEqual(kinds(at('', { status: 500 })), ['status: answers 500']);
  assert.deepEqual(kinds(at('', { status: 308 })), ['status: sends on to another page (308)']);
  assert.deepEqual(kinds(at('', { status: 0 })), ['status: does not answer']);
  assert.deepEqual(kinds(at('<title> </title><p>x</p>')), ['title: no title', 'h1: no main heading']);
  assert.deepEqual(kinds(at(`${good}<h1>Two</h1>`, { ms: 4200 })), ['h1: 2 main headings', 'slow: takes 4 seconds']);
  assert.deepEqual(kinds(at(good.replace('<head>', '<head><meta name="robots" content="noindex, follow">'))), ['noindex: hidden from search engines']);
  assert.deepEqual(kinds(at(good, { robots: 'noindex' })), ['noindex: hidden from search engines']);
  assert.deepEqual(kinds(at(good, { robots: 'noindex' }), true), []);   // the whole site is closed on purpose
});
test('only links to public pages of this site are opened', () => assert.deepEqual(walkLinks('<a href="/fees?x=1#a">a</a><a href="https://site.example.test/faq/">b</a><a href="/go/telegram">c</a><a href="/account/sign-in">d</a><a href="https://other.example.test/x">e</a><a href="#top">f</a><a href="/guide">g</a>', site[0]!, '/'), ['/fees', '/faq', '/guide']));
test('a night has every page of the site and a share of each grid, never more than the limit, and other ones the next night', () => {
  const parts = [{ name: 'a', count: 1000, url: (i: number) => `/a/${i}` }, { name: 'b', count: 3, url: (i: number) => `/b/${i}` }], own = ['/', '/fees'];
  const one = nightPages(own, parts, '2031-05-01', 52), two = nightPages(own, parts, '2031-05-02', 52);
  assert.ok(one.length <= 52 && one.length > 25, String(one.length)); assert.deepEqual(one.slice(0, 2), own); assert.ok(one.includes('/b/0') && one.includes('/b/2'));
  assert.deepEqual(nightPages(own, parts, '2031-05-01', 52), one); assert.notDeepEqual(one, two);
  assert.deepEqual(nightPages(own, parts, '2031-05-01', 1), ['/']);
});
