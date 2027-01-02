import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { demoFetch } from './demo/demo.ts';
import { placeOf } from './links.ts';

const root = join(import.meta.dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const answers = JSON.parse(read('src/demo/answers.json')) as Record<string, any>;
const ask = async (method: string, path: string, body?: unknown) => (await demoFetch('https://x.test/api', answers)(`https://x.test/api${path}`, { method, headers: {}, ...(body ? { body: JSON.stringify(body) } : {}) })).json() as Promise<any>;

test('the sample build answers what was recorded and refuses every change in words', async () => {
  assert.equal((await ask('GET', '/meta')).ok, true);
  assert.equal((await ask('GET', '/staff/me')).data.role, 'super_admin');
  assert.equal((await ask('POST', '/staff/read', { tier: 'staff', name: 'dashboard', p: { other: 1 } })).ok, true);
  for (const p of ['/account/act', '/staff/do', '/support', '/auth/exchange', '/public/lead']) { const r = await ask('POST', p, { op: 'card_freeze' }); assert.equal(r.ok, false); assert.match(r.error, /sample build/); }
});
test('every link for the pictures opens a place in the app, and each portal is there', () => {
  const list = JSON.parse(read('scripts/shots/screens.json')) as Array<{ name: string; path: string }>;
  assert.ok(list.length >= 90);
  const portals = new Set<string>();
  for (const s of list) { const p = placeOf(`piggybank://${s.path}`); assert.equal(p?.k, 'go', s.path); if (p?.k === 'go') portals.add(p.portal); }
  assert.deepEqual([...portals].sort(), ['admin', 'card', 'explore', 'investor', 'team']);
});
test('the recording holds made-up people only', () => {
  const t = read('src/demo/answers.json').replace(/"base64": "[A-Za-z0-9+/=]+"/g, '"base64": ""');   // a picture's letters are not a key
  for (const m of t.match(/[\w.+-]+@[\w.-]+\w/g) ?? []) assert.match(m, /@(example\.test|piggybank\.cards)$/, m);
  assert.doesNotMatch(t, /127\.0\.0\.1|localhost|[0-9a-f]{64}|"(password|secret|pin|cvv|pan)":\s*"|"token":\s*"[^"]{12}/i);
});
test('no store build can carry the sample data', () => {
  const resolve = (env: Record<string, string>) => execFileSync(process.execPath, ['-e', "const c=require('./metro.config.js');const r=c.resolver.resolveRequest({resolveRequest:(_c,n)=>({type:'sourceFile',filePath:n})},'./answers.json','ios');console.log(r.type)"], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PB_DEMO: '', EAS_BUILD: '', ...env } }).trim();
  assert.equal(resolve({}), 'empty'); assert.equal(resolve({ PB_DEMO: '1' }), 'sourceFile');
  assert.throws(() => resolve({ PB_DEMO: '1', EAS_BUILD: 'true' }));
  assert.match(read('.easignore'), /^src\/demo\/answers\.json$/m);
  assert.doesNotMatch(read('eas.json'), /PB_DEMO/);
  const wf = join(root, '../../.github/workflows');
  for (const f of readdirSync(wf)) { const s = readFileSync(join(wf, f), 'utf8'); if (/PB_DEMO/.test(s)) { assert.ok(['apps-native-shots.yml', 'apps-native-mac.yml', 'app-opens.yml'].includes(f), f); assert.doesNotMatch(s, /secrets\.[A-Z]|eas-cli/); } }
  assert.ok(existsSync(join(root, 'metro.config.js')));
});
