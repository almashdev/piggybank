import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkInitData, signInitData, webAppKey } from './webapp.ts';

const KEY = '123456:TEST-token-for-the-tests', NOW = 1_800_000_000_000, at = (s: number) => String(NOW / 1000 - s);
const user = JSON.stringify({ id: 555010001, first_name: 'Pat', username: 'pat_test' });
const data = (o: Record<string, string> = {}, key = KEY) => signInitData({ auth_date: at(10), query_id: 'AAE', user, signature: 'x', ...o }, key);
test('launch data signed with the bot token names the person', () => {
  const r = checkInitData(data(), KEY, NOW);
  assert.ok(r.ok && r.user.id === 555010001 && r.user.username === 'pat_test' && /^[0-9a-f]{64}$/.test(r.hash));
});
test('a changed field, another token, no hash and a doubled field are refused', () => {
  assert.deepEqual(checkInitData(data().replace('555010001', '555010002'), KEY, NOW), { ok: false, why: 'forged' });
  assert.deepEqual(checkInitData(data({}, '999999:another-token-entirely'), KEY, NOW), { ok: false, why: 'forged' });
  assert.deepEqual(checkInitData(data().replace(/&hash=.*/, ''), KEY, NOW), { ok: false, why: 'forged' });
  assert.deepEqual(checkInitData(`${data()}&user=${encodeURIComponent(user)}`, KEY, NOW), { ok: false, why: 'forged' });
});
test('an hour is the most, and nothing opens from the future', () => {
  assert.ok(checkInitData(data({ auth_date: at(3599) }), KEY, NOW).ok);
  assert.deepEqual(checkInitData(data({ auth_date: at(3601) }), KEY, NOW), { ok: false, why: 'old' });
  assert.deepEqual(checkInitData(data({ auth_date: at(-120) }), KEY, NOW), { ok: false, why: 'old' });
});
test('a bot, an odd id, no data and a server without a token are refused', () => {
  assert.equal(checkInitData(data({ user: '{"id":5,"is_bot":true}' }), KEY, NOW).ok, false);
  assert.equal(checkInitData(data({ user: '{"id":"5"}' }), KEY, NOW).ok, false);
  assert.deepEqual(checkInitData('', KEY, NOW), { ok: false, why: 'missing' });
  assert.deepEqual(checkInitData(data({}, ''), '', NOW), { ok: false, why: 'missing' });
});
test('the fake key is used only with the fake integrations on', () => {
  assert.equal(webAppKey({ PB_FAKE_INTEGRATIONS: '1', TELEGRAM_WEBHOOK_SECRET: '' } as unknown as NodeJS.ProcessEnv), '');
  assert.match(webAppKey({ PB_FAKE_INTEGRATIONS: '1', TELEGRAM_WEBHOOK_SECRET: 's' } as unknown as NodeJS.ProcessEnv), /^fake:[0-9a-f]{64}$/);
  assert.equal(webAppKey({ TELEGRAM_WEBHOOK_SECRET: 's' } as unknown as NodeJS.ProcessEnv), '');
});
