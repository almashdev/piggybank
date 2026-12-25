import test from 'node:test';
import assert from 'node:assert/strict';
import { deviceName, ipNetwork, placeName } from './device.ts';

test('a browser gets a name a person knows', () => {
  assert.equal(deviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'), 'Safari on iPhone');
  assert.equal(deviceName('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0'), 'Edge on Windows');
  assert.equal(deviceName('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36'), 'Chrome on Android');
  assert.equal(deviceName('Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:130.0) Gecko/20100101 Firefox/130.0'), 'Firefox on Mac');
  assert.equal(deviceName('okhttp/4.12.0', true), 'The app on Android');
  assert.equal(deviceName('PiggyBank/12 CFNetwork/1568 Darwin/24.0.0', true), 'The app on iPhone');
  assert.equal(deviceName(''), 'An unknown browser');
});
test('a country code becomes a country, anything else nothing', () => {
  assert.equal(placeName('CA'), 'Canada');
  for (const x of ['T1', 'XX', '', null, 'canada']) assert.equal(placeName(x), null);
});
test('addresses of one IPv6 line count as one network', () => {
  assert.equal(ipNetwork('2001:db8:1:2:3:4:5:6'), ipNetwork('2001:db8:1:2:ffff::1'));
  assert.notEqual(ipNetwork('2001:db8:1:2::1'), ipNetwork('2001:db8:1:3::1'));
  assert.equal(ipNetwork('2001:DB8::1'), '2001:db8:0:0::/64');
  assert.equal(ipNetwork('::1'), '0:0:0:0::/64');
  assert.equal(ipNetwork('203.0.113.7'), '203.0.113.7');
  assert.equal(ipNetwork('::ffff:203.0.113.7'), '203.0.113.7');
  assert.equal(ipNetwork('unknown'), 'unknown');
});
