import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cspHeader, securityHeaders } from '@almash/kit/src/security/csp.ts';
import { pageFaults } from './page-faults.ts';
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
