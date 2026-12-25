import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { safeNext } from './safe-next.ts';

test('a path on this site comes back as it is', () => {
  for (const p of ['/', '/staff', '/staff/leads?q=a&b=1#x', '/a/b/c']) assert.equal(safeNext(p, '/staff'), p);
});
test('the answer never leaves this site, however the path is written', () => {
  const bad = ['/x/..//site.example.test', '/.//site.example.test', '/staff/..//site.example.test/sign-in', '//site.example.test', '/\\site.example.test', '/%2F/site.example.test', '/x/%2e%2e//site.example.test', '/%2e//site.example.test', 'https://site.example.test', 'javascript:alert(1)', '', null, undefined];
  for (const p of bad) {
    const to = safeNext(p, '/staff');
    assert.equal(new URL(to, 'https://here.example.test').origin, 'https://here.example.test', String(p));
    assert.ok(!to.startsWith('//'), String(p));
  }
  for (const p of bad.slice(0, 3)) assert.equal(safeNext(p, '/staff'), '/staff');
});
test('every return path in the repo goes through this file', () => {
  const root = new URL('../', import.meta.url).pathname, other: string[] = [];
  for (const f of readdirSync(root, { recursive: true, encoding: 'utf8' })) if (/\.tsx?$/.test(f) && !f.startsWith('lib/safe-next') && /kit\/(src\/)?security(\/(index|safe-next)(\.ts)?)?'/.test(readFileSync(`${root}/${f}`, 'utf8')) && /\bsafeNext\b/.test(readFileSync(`${root}/${f}`, 'utf8'))) other.push(f);
  assert.deepEqual(other, []);
});
