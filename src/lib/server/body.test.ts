import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { readBody, readForm } from './body.ts';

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
test('an upload is read up to its limit, also when nobody says how long it is', async () => {
  const fd = new FormData(); fd.set('id', '7'); fd.set('file', new File(['photo'], 'a.jpg'));
  const got = await readForm(new Request('https://x.example.test', { method: 'POST', body: fd }), 5000);
  assert.ok(got instanceof FormData && got.get('id') === '7' && (got.get('file') as File).name === 'a.jpg');
  let sent = 0;
  const endless = new ReadableStream<Uint8Array>({ pull(c) { sent += 1000; c.enqueue(new Uint8Array(1000)); } });
  assert.equal(await readForm(post(endless, { 'content-type': 'multipart/form-data; boundary=x' }), 10_000), 'large');
  assert.ok(sent < 20_000);
  assert.equal(await readForm(post('hello'), 5000), null);
});
test('no route reads an upload without a limit', () => {
  const app = new URL('../../app', import.meta.url).pathname, bad: string[] = [];
  for (const f of readdirSync(app, { recursive: true, encoding: 'utf8' })) if (f.endsWith('route.ts') && /req(uest)?\.formData\(\)/.test(readFileSync(`${app}/${f}`, 'utf8'))) bad.push(f);
  assert.deepEqual(bad, []);
});
