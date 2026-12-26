import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fcmMessage } from '@almash/kit/push';
import { categoryOf, hushed, withButtons } from './mobile-push.ts';
import { rateKey, STORE_LINKS } from './mobile-limits.ts';

const due = { token: 'tok', platform: 'ios', payload: { title: '$48.00 at Cafe', body: 'Open PiggyBank to read it.', url: '/account/transactions', tag: 'transactions' } };
const built = () => fcmMessage(due, { name: 'PiggyBank', color: '#FF4FA3' }) as Parameters<typeof withButtons>[0];
test('a customer alert carries the buttons of its topic, a team alert none', () => {
  assert.equal(categoryOf(due.payload), 'payment');
  assert.equal(categoryOf({ tag: 'funding', url: '/account/topup' }), 'topup');
  assert.equal(categoryOf({ tag: 'transactions', url: '/staff/alerts' }), null);
  assert.equal(categoryOf({ tag: 'account', url: '/account' }), null);
  const m = withButtons(built(), 'payment', 'ios', false).message!;
  assert.equal((m.apns!.payload!.aps as { category: string }).category, 'payment');
  assert.equal(m.notification!.title, '$48.00 at Cafe');
});
test('an alert is never without words: Android keeps the drawn alert, and the data-only road carries title and body', () => {
  assert.ok(withButtons(built(), 'payment', 'android', false).message!.notification!.title);
  const m = withButtons(built(), 'payment', 'android', true).message!;
  assert.equal(m.notification, undefined);
  assert.ok(m.data!.title && m.data!.body && m.data!.category === 'payment');
});
test('an alert that can wait makes no sound on either phone; every other alert is untouched', () => {
  const m = hushed(built(), true).message!, note = m.android!.notification as Record<string, unknown>, aps = m.apns!.payload!.aps!;
  assert.deepEqual([note.channel_id, 'default_sound' in note, m.android!.priority, 'sound' in aps, aps['interruption-level'], m.notification!.title], ['quiet', false, 'NORMAL', false, 'passive', '$48.00 at Cafe']);
  assert.deepEqual(hushed(built(), false), built());
});
test('two signed-in phones on one address do not share an allowance; sign-in tries do', () => {
  assert.notEqual(rateKey('POST /account/read', 'a', 'ip').key, rateKey('POST /account/read', 'b', 'ip').key);
  assert.deepEqual(rateKey('GET /meta', null, 'ip'), { key: 'm:ip', max: 240 });
  assert.deepEqual(rateKey('POST /auth/password', 'a', 'ip'), { key: 'm:in:ip', max: 20 });
  assert.deepEqual(rateKey('POST /staff/sign-in', null, 'ip'), { key: 'm:in:ip', max: 20 });
  assert.equal(rateKey('POST /auth/options', null, 'ip').max, 240);
});
test('the store address is only made from a real app number', () => {
  assert.equal(STORE_LINKS(undefined).ios, null);
  assert.equal(STORE_LINKS('6740000000').ios, 'https://apps.apple.com/app/id6740000000');
});
