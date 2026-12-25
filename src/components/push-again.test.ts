import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clearOn, keepNotices, markOn, subscribesAgain } from './push-again.ts';

test('only a granted browser that lost its subscription, where notices were on, subscribes again', () => {
  const s = { permission: 'granted', subscribed: false, hasKey: true, wasOn: true };
  assert.equal(subscribesAgain(s), true);
  for (const off of [{ permission: 'default' }, { permission: 'denied' }, { subscribed: true }, { hasKey: false }, { wasOn: false }])
    assert.equal(subscribesAgain({ ...s, ...off }), false, JSON.stringify(off));
});

test('a dropped subscription comes back for the same person, never after Turn off, for another person or with a question', async () => {
  const items = new Map<string, string>();
  const store = { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v), removeItem: (k: string) => void items.delete(k) };
  let subscribes = 0, asked = 0;
  const posted: unknown[] = [];
  const pushManager = { getSubscription: async () => null, subscribe: async () => { subscribes++; return { endpoint: 'https://fcm.googleapis.com/fcm/send/x', getKey: () => new ArrayBuffer(2), unsubscribe: async () => true }; } };
  const Notification = { permission: 'granted', requestPermission: async () => { asked++; return 'granted'; } };
  const set = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  set('localStorage', store); set('Notification', Notification); set('window', { PushManager: 1, Notification });
  set('navigator', { serviceWorker: { getRegistration: async () => undefined, register: async () => ({ pushManager }), ready: Promise.resolve() } });
  set('fetch', async (_u: string, i: { body: string }) => { posted.push(JSON.parse(i.body)); return Response.json({ ok: true }); });
  const me = { as: 'cardholder' as const, who: 'person-1' };

  await keepNotices('AAAA', me);
  assert.equal(subscribes, 0, 'never turned on here');
  markOn(() => store, me);
  await keepNotices('AAAA', { as: 'cardholder', who: 'person-2' });
  await keepNotices('AAAA', { as: 'staff', who: 'person-1' });
  await keepNotices('', me);
  Notification.permission = 'default';
  await keepNotices('AAAA', me);
  assert.equal(subscribes, 0);
  Notification.permission = 'granted';
  await Promise.all([keepNotices('AAAA', me), keepNotices('AAAA', me)]);
  assert.equal(subscribes, 1, 'once, also when two parts of the page ask');
  assert.deepEqual(posted, [{ endpoint: 'https://fcm.googleapis.com/fcm/send/x', p256dh: 'AAA', auth: 'AAA', as: 'cardholder' }]);
  clearOn(() => store);
  await keepNotices('AAAA', me);
  assert.equal(subscribes, 1, 'turned off stays off');
  assert.equal(asked, 0, 'the browser is never asked without a tap');
});
