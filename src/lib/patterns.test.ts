import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

test('every pattern on a field is one the browser accepts: it reads them with the v flag and skips a wrong one in silence', () => {
  const src = new URL('../', import.meta.url), bad: string[] = [];
  let seen = 0;
  for (const f of readdirSync(src, { recursive: true, encoding: 'utf8' })) {
    if (!f.endsWith('.tsx')) continue;
    for (const [, p] of readFileSync(new URL(f, src), 'utf8').matchAll(/\bpattern="([^"]+)"/g)) { seen++; try { new RegExp(`^(?:${p})$`, 'v'); } catch { bad.push(`${f}: ${p}`); } }
  }
  assert.ok(seen > 20); assert.deepEqual(bad, []);
});
