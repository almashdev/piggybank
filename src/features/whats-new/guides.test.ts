import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { NOTE_GUIDES, STAFF_NOTES } from './notes.ts';

// The kit's learn check asks a changed screen for a changed guide. These two ask more: that a guide explains what was announced.
const at = (p: string) => new URL(`../../../${p}`, import.meta.url);
const guides = Object.fromEntries(readdirSync(at('docs/guides/src/')).map((f) => [f.replace('.md', ''), readFileSync(at(`docs/guides/src/${f}`), 'utf8')]));

test('every What is new release names the guide chapters that explain it, and they exist', () => {
  for (const { release } of STAFF_NOTES) {
    const at = NOTE_GUIDES[release] ?? [];
    assert.ok(at.length, `${release}: write the chapter in docs/guides/src and name it in NOTE_GUIDES (src/features/whats-new/notes.ts)`);
    for (const x of at) { const [portal, slug] = x.split('#'); assert.ok(guides[portal!]?.includes(`{#${slug}}`), `${release}: no chapter ${x} in docs/guides/src`); }
  }
});
test('every screen or button a change record announces to the team or to cardholders is in a guide', () => {
  const all = Object.values(guides).join('\n').toLowerCase(), missing: string[] = [];
  for (const f of readdirSync(at('docs/changes/')).filter((x) => /^\d{4}_/.test(x))) {
    for (const part of readFileSync(at(`docs/changes/${f}`), 'utf8').split(/^## /m).filter((x) => /^For (staff|the team|cardholders)/.test(x)))
      for (const m of part.matchAll(/\*\*([^*]+)\*\*/g)) if (!all.includes(m[1]!.toLowerCase())) missing.push(`${f}: ${m[1]}`);
  }
  assert.deepEqual(missing, [], 'explain these in docs/guides/src');
});
