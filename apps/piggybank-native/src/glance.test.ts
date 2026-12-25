import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { quickItems } from '@almash/kit/native-app/glance';
import { lookOf } from '@almash/kit/glance';
import { GLANCE_MIN_APP, LOOK } from '../../../src/server/glance-view.ts';
import { answered } from './alerts.ts';
import { growthPlace } from './growthRole.ts';
import { placeOf } from './links.ts';
import { QUICK, quickRoles } from './quick.ts';
import { colors } from './theme.ts';

const read = (p: string) => readFileSync(join(import.meta.dirname, '..', p), 'utf8');

test('the menu on the icon: four at most a role, each opens a place of its own that the role may see', () => {
  for (const [role, list] of QUICK) {
    assert.ok(list.length > 0 && list.length <= 4, role);
    const places = list.map((q) => { const p = placeOf(q.path); assert.ok(p, `${role}: ${q.path}`); return JSON.stringify(role === 'growth' && p.k === 'go' ? growthPlace(p) : p); });
    assert.equal(new Set(places).size, list.length, `${role}: ${places.join(' ')}`);
  }
  assert.equal(quickItems(QUICK, quickRoles(true, 'support'), 'ios')[0]!.id, 'freeze');
  assert.equal(quickItems(QUICK, quickRoles(false, 'super_admin'), 'ios')[1]!.id, 'approvals');
  assert.equal(quickItems(QUICK, quickRoles(false, null), 'android')[0]!.id, 'how');
  assert.ok(!JSON.stringify(QUICK.find(([r]) => r === 'growth')).includes('inbox'));
});
test('a tap on an alert opens its page, Not me freezes, OK opens nothing', () => {
  const r = { notification: { request: { content: { data: { url: '/account/topup' } } } } };
  assert.equal(answered(r, 'expo.modules.notifications.actions.DEFAULT'), r); assert.equal(answered(r, 'open'), r); assert.equal(answered(r), r);
  assert.equal(answered(r, 'not_me').notification.request.content.data.url, '/shortcut/freeze');
  assert.equal(answered(r, 'ok').notification.request.content.data.url, null);
  assert.match(read('App.tsx'), /useAlertTaps\(iosTaps, androidTaps, openUrl, ready\)/);
  assert.match(read('App.tsx'), /if \(!now\.current\.ready \|\| now\.current\.locked/);   // a tap on a locked app waits for Face ID
});
test('a card the site starts looks like one the app starts, and this version is the first that draws one', () => {
  assert.deepEqual(LOOK, lookOf({ name: 'PiggyBank', light: colors, dark: colors }, 'piggybank', 'creditcard.fill'));
  assert.equal(GLANCE_MIN_APP, '1.1.0');
});
test('a phone that starts behind the Lock Screen does not forget who is signed in, and a sign-out reads the widget again', () => {
  assert.match(read('src/session.ts'), /get: \(\): Promise<string \| null> => peek\(\)\.catch\(\(\) => null\)/);
  assert.match(read('src/glance.ts'), /const s = await peekSignIns\(\)\.catch\(\(\) => null\);\n  if \(!s\) return null;/);
  assert.match(read('App.tsx'), /useGlance\(glance, \[\.\.\.roles, staff\?\.aal, turn\]\.join\(\), ready\)/);
  assert.match(read('index.ts'), /setBackgroundMessageHandler\(getMessaging\(\), \(\) => glance\.run\(true\)\)/);
});
