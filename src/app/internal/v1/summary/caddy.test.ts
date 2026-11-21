import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The hub's business card must get through Caddy, and nothing else under /internal may (audit finding 11).
const caddy = readFileSync(new URL('../../../../../infra/caddy/Caddyfile', import.meta.url), 'utf8');
test('Caddy lets only GET /internal/v1/summary with a bearer key through; every other /internal path is 404', () => {
  const block = /@internal \{([\s\S]*?)\n\t\}\n\trespond @internal 404/.exec(caddy);
  assert.ok(block, 'the @internal matcher answers 404');
  assert.match(block![1]!, /path \/internal \/internal\/\*/);
  assert.match(block![1]!, /not \{\s*method GET\s*path \/internal\/v1\/summary\s*header Authorization "Bearer \*"\s*\}/);
  assert.doesNotMatch(caddy, /@internal path \/internal \/internal\/\*\n\trespond @internal 404/, 'the old blanket 404 that blocked the hub card is gone');
});
test('the site file is PiggyBank\'s own and imports the shared rules', () => {
  const site = readFileSync(new URL('../../../../../infra/site.caddy', import.meta.url), 'utf8');
  assert.match(site, /^piggybank\.cards \{/m);
  assert.match(site, /import pb_common/);
  assert.doesNotMatch(site, /__DOMAIN__|__SLUG__|api\./);
});
test('the summary route compares the key\'s hash in constant time and answers GET only', () => {
  const r = readFileSync(new URL('./route.ts', import.meta.url), 'utf8');
  assert.match(r, /timingSafeEqual/);
  assert.match(r, /HUB_READ_KEY_SHA256/);
  assert.doesNotMatch(r, /export async function (POST|PUT|PATCH|DELETE)/);
});
