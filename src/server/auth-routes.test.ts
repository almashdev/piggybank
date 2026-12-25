import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

// REQ-112: which routes of the sign-in service (/auth/v1) the public can reach. This app keeps its own accounts and sessions,
// so nothing outside the server signs in there. Code that starts to use it fails the first test until its routes are named in
// infra/site.caddy and here.
const root = new URL('../../', import.meta.url).pathname;

test('no page, route or app screen calls the sign-in service', () => {
  const files = (d: string): string[] => readdirSync(join(root, d)).flatMap((f) => {
    if (f === 'node_modules') return [];
    const p = `${d}/${f}`;
    return statSync(join(root, p)).isDirectory() ? files(p) : /\.(tsx?|mjs|js)$/.test(f) && !/\.test\./.test(f) ? [p] : [];
  });
  const uses = [...files('src'), ...files('apps')].filter((p) => /\/auth\/v1\b|@supabase\/|gotrue|SUPABASE_ANON_KEY/i.test(readFileSync(join(root, p), 'utf8')));
  assert.deepEqual(uses, [], 'name the routes these files need in infra/site.caddy, then here');
});

test('PiggyBank\'s own site file serves no sign-in service at all', () => {
  assert.doesNotMatch(readFileSync(join(root, 'infra/site.caddy'), 'utf8'), /\/auth\/v1|:9999/);
});
