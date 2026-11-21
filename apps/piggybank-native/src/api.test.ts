import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApi, linkToken } from './api.ts';

const answer = (body: unknown) => async () => ({ status: 200, json: async () => body });
test('the client sends the build and the bearer token and returns the server answer', async () => {
  let seen: { url: string; headers: Record<string, string>; body?: string } | null = null;
  const api = createApi('https://example.test/api/m/v1', 7, async () => 'tok', async (url, init) => { seen = { url, ...init }; return { status: 200, json: async () => ({ ok: true, data: { unread: 0, rows: [] } }) }; });
  const r = await api.updates(true);
  assert.equal(r.ok, true);
  assert.equal(seen!.url, 'https://example.test/api/m/v1/updates?mark_read=1');
  assert.equal(seen!.headers.authorization, 'Bearer tok');
  assert.equal(seen!.headers['x-pb-build'], '7');
});
test('no token means no authorization header, and a body is JSON', async () => {
  let seen: { headers: Record<string, string>; body?: string } | null = null;
  const api = createApi('https://example.test', 1, async () => null, async (_u, init) => { seen = init; return { status: 200, json: async () => ({ ok: true, data: { sent: true } }) }; });
  await api.sendLink('a@example.test');
  assert.equal(seen!.headers.authorization, undefined);
  assert.equal(seen!.body, JSON.stringify({ email: 'a@example.test' }));
});
test('a dead network is an offline answer, a non-answer is a plain refusal', async () => {
  const off = await createApi('https://x.test', 1, async () => null, async () => { throw new Error('down'); }).meta();
  assert.deepEqual(off.ok === false && off.code, 'offline');
  const odd = await createApi('https://x.test', 1, async () => null, answer('<html>')).meta();
  assert.deepEqual(odd.ok === false && odd.code, 'refused');
});
test('the sign-in link token is read from the site link or the app link only', () => {
  const t = 'A'.repeat(43);
  assert.equal(linkToken(`https://piggybank.cards/account/verify?t=${t}`), t);
  assert.equal(linkToken(`piggybank://verify?t=${t}`), t);
  assert.equal(linkToken(`https://evil.test/account/verify?t=${t}`), null);
  assert.equal(linkToken('https://piggybank.cards/account/verify?t=short'), null);
});
