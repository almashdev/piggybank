import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { androidAssetLinks, APP_ID, APP_PATHS, APP_UA, appleAssociation, appPlatform, isAppShell } from './shell.ts';

test('the site recognises the app by its user agent token', () => {
  assert.equal(isAppShell(`Mozilla/5.0 (iPhone) Mobile/15E148 ${APP_UA} ios`), true);
  assert.equal(appPlatform(`Mozilla/5.0 (iPhone) Mobile/15E148 ${APP_UA} ios`), 'ios');
  assert.equal(appPlatform(`Mozilla/5.0 (Linux; Android 15) ${APP_UA} android`), 'android');
  assert.equal(isAppShell('Mozilla/5.0 (iPhone) Safari'), false);
  assert.equal(appPlatform(null), null);
});
test('the app config and the site agree on the id, the token and the address', () => {
  const cfg = readFileSync(new URL('../../../apps/piggybank/capacitor.config.ts', import.meta.url), 'utf8');
  assert.ok(cfg.includes(`appId: '${APP_ID}'`));
  assert.ok(cfg.includes(`APP_UA = '${APP_UA}'`));
  assert.ok(cfg.includes("const SITE = 'https://piggybank.cards'"));
  assert.doesNotMatch(cfg.replace(/\/\/.*$/gm, ''), /camera|geolocation|stripe/i);
});
test('the association files are made only from valid ids', () => {
  assert.equal(appleAssociation(undefined), null);
  assert.equal(appleAssociation('bad'), null);
  const a = appleAssociation('ABCDE12345') as { applinks: { details: Array<{ appIDs: string[] }> } };
  assert.deepEqual(a.applinks.details[0]!.appIDs, [`ABCDE12345.${APP_ID}`]);
  assert.equal(androidAssetLinks(''), null);
  assert.equal(androidAssetLinks('not-a-fingerprint'), null);
  const fp = Array.from({ length: 32 }, (_, i) => (i + 16).toString(16).toUpperCase().padStart(2, '0')).join(':');
  const l = androidAssetLinks(`${fp.toLowerCase()}, junk`) as Array<{ target: { package_name: string; sha256_cert_fingerprints: string[] } }>;
  assert.equal(l[0]!.target.package_name, APP_ID);
  assert.deepEqual(l[0]!.target.sha256_cert_fingerprints, [fp]);
});
test('every address the site hands to the app is in the Android filters too, and no money or machine address is', () => {
  const app = JSON.parse(readFileSync(new URL('../../../apps/piggybank-native/app.json', import.meta.url), 'utf8')) as { expo: { android: { intentFilters: Array<{ data: Array<{ path?: string; pathPrefix?: string }> }> } } };
  const android = app.expo.android.intentFilters.flatMap((f) => f.data).map((d) => d.path ?? `${d.pathPrefix}*`).sort();
  assert.deepEqual(android, [...APP_PATHS].sort());
  for (const p of APP_PATHS) assert.doesNotMatch(p, /^\/(api|go|r|fake-issuer|sign-in|staff|admin)(\/|$)/);
});
