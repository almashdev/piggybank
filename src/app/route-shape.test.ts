import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// A segment loading.tsx streams the page, so notFound() and redirect() inside it answer 200 (soft 404s and meta-refresh
// redirects). Public pages and the cardholder account can 404 or redirect: they show skeletons inside <Suspense> instead.
const APP = new URL('.', import.meta.url).pathname;
function walk(dir: string): string[] { return readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; }); }
test('no segment loading.tsx on public routes or the cardholder account', () => {
  const bad = walk(APP).filter((p) => p.endsWith('/loading.tsx')).map((p) => p.slice(APP.length)).filter((p) => !p.startsWith('staff/') && !p.startsWith('admin/'));
  assert.deepEqual(bad, []);
});
