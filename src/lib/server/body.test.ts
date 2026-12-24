import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readBody } from './body.ts';

const post = (body: BodyInit, headers: Record<string, string> = {}) => new Request('https://x.example.test', { method: 'POST', body, headers, duplex: 'half' } as RequestInit);
test('a body up to the limit is read whole', async () => {
  assert.equal((await readBody(post('hello'), 5))!.toString(), 'hello');
  assert.equal((await readBody(new Request('https://x.example.test'), 5))!.length, 0);
});
test('a longer body is refused by its stated length before anything is read', async () => {
  assert.equal(await readBody(post('hi', { 'content-length': '999' }), 5), null);
});
test('a stream with no length is cut off at the limit, not read to its end', async () => {
  let sent = 0;
  const endless = new ReadableStream<Uint8Array>({ pull(c) { sent += 1000; c.enqueue(new Uint8Array(1000)); } });
  assert.equal(await readBody(post(endless), 10_000), null);
  assert.ok(sent < 20_000, `read ${sent} bytes`);
});
