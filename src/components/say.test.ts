import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sayMs } from './say.ts';

test('a longer confirmation stays longer, inside its limits', () => {
  assert.equal(sayMs('Saved.'), 4200);
  assert.ok(sayMs('x'.repeat(100)) > 7000);
  assert.equal(sayMs('x'.repeat(1000)), 12_000);
});
test('every portal has the one toast host, and the form speaks from its action, not from an effect that dies with the form', () => {
  const src = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
  for (const f of ['../app/account/layout.tsx', '../features/portal/ui.tsx']) assert.match(src(f), /<ToastHost \/>/, f);
  assert.match(src('./client.tsx'), /const r = await action\(s, fd\);\s*\n\s*if \(portal && r\?\.ok/);
  assert.doesNotMatch(src('./client.tsx'), /<Said /);
});
