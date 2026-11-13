import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createVerify } from 'node:crypto';
import { allowedEndpoint, FakePush, newVapidKeys, realPush, vapidHeader, vapidPublicKeyObject } from './index.ts';

const E = 'https://fcm.googleapis.com/fcm/send/abc123';
test('only real push services are ever posted to', () => {
  for (const ok of [E, 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://db5p.notify.windows.com/w/?token=x']) assert.equal(allowedEndpoint(ok), true, ok);
  for (const bad of ['http://fcm.googleapis.com/x', 'https://127.0.0.1/x', 'https://evil.example.test/fcm.googleapis.com/', 'https://googleapis.com.evil.example.test/x', 'https://user@fcm.googleapis.com/x', 'https://fcm.googleapis.com'])
    assert.equal(allowedEndpoint(bad), false, bad);
});
test('the VAPID token is a valid ES256 signature over the service origin, the subject and an expiry', () => {
  const k = newVapidKeys(), v = { ...k, subject: 'mailto:push@example.test' };
  const h = vapidHeader(v, E, 1_700_000_000_000);
  const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(h)!;
  assert.equal(m[4], k.publicKey);
  const claims = JSON.parse(Buffer.from(m[2]!, 'base64url').toString());
  assert.deepEqual(claims, { aud: 'https://fcm.googleapis.com', exp: 1_700_000_000 + 43_200, sub: 'mailto:push@example.test' });
  assert.equal(createVerify('SHA256').update(`${m[1]}.${m[2]}`).verify({ key: vapidPublicKeyObject(k.publicKey), dsaEncoding: 'ieee-p1363' }, Buffer.from(m[3]!, 'base64url')), true);
});
test('a push has no payload; 201 is sent, 410 retires the subscription, an unknown address is never fetched', async () => {
  const k = newVapidKeys(), calls: Array<{ url: string; body: unknown; auth: string }> = [];
  let status = 201;
  const f = (async (url: string, o: RequestInit) => { calls.push({ url, body: o.body, auth: (o.headers as Record<string, string>).authorization! }); return new Response(null, { status }); }) as unknown as typeof fetch;
  const p = realPush({ ...k, subject: 'mailto:push@example.test' }, f);
  assert.deepEqual(await p.send(E), { ok: true });
  assert.equal(calls[0]!.body, undefined);
  assert.match(calls[0]!.auth, /^vapid t=/);
  status = 410;
  assert.equal((await p.send(E)).gone, true);
  assert.equal((await p.send('https://internal.example.test/x')).ok, false);
  assert.equal(calls.length, 2);
  assert.equal((await new FakePush().send(E)).ok, true);
});
