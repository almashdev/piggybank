import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// REQ-086, Jan 1: every public page is offered to search. A page may say noindex only when it is not there, offers nothing for the moment (PausedRoute), or is one of these tools.
const TOOLS = ['search/page.tsx', 'unsubscribe/page.tsx', 'status/updates/page.tsx', '[...rest]/page.tsx', 'not-found.tsx'];
const lines = (dir: URL, skip: (f: string) => boolean) => readdirSync(dir, { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f) && !skip(f))
  .flatMap((f) => readFileSync(new URL(f, dir), 'utf8').split('\n').filter((l) => /index: false|noindex: true/.test(l)).map((l) => `${f}: ${l.trim()}`));
test('no public page is held back from search', () => {
  const site = lines(new URL('../../app/(site)/', import.meta.url), (f) => TOOLS.includes(f)), grids = lines(new URL('../seo/', import.meta.url), (f) => ['NotOffered.tsx', 'PausedRoute.tsx'].includes(f));
  assert.ok(site.length > 5, 'the pages were read');
  assert.deepEqual([...site, ...grids].filter((l) => !/not found'/i.test(l)), []);
});
