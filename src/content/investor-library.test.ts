import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { LIBRARY, READING } from './investor-library.ts';
import { deck } from './deck.ts';
import { deckNews } from './deck-news.ts';

test('the four documents the invitation names can be read, and a page explains the portal', () => {
  assert.deepEqual(READING.map((d) => d.slug), ['business-plan', 'forecast', 'features', 'pitch-deck', 'portal-guide']);
});
test('every table with money or people in it says to confirm or names its source, and sources exist', () => {
  for (const d of LIBRARY) for (const p of d.parts) {
    const cells = (p.table?.rows ?? []).flatMap((r) => r.slice(1));
    if (!p.source && cells.length) assert.ok(cells.every((c) => !/^\$?\d/.test(c)), `${d.title}, ${p.h}: a number without a source`);
    for (const f of p.source?.match(/docs\/[\w/.-]+\.md/g) ?? []) assert.ok(existsSync(new URL(`../../${f}`, import.meta.url)), `${f} is not there`);
    for (const r of p.table?.rows ?? []) assert.equal(r.length, p.table!.head.length, `${d.title}, ${p.h}`);
  }
});
// An investor reads the deck with its sources and notes, the updates, and the documents without their sources.
const BUILDER = /docs\/|\.(md|ts|sql)\b|`|\b(migrations?|schema|deploy(ed)?|repo|repository|CI|adapter|webhook|endpoint|kit \d|R\d+[A-Z]?|Blowfish|Cloudflare|Vercel|Amazon|Postgres|GitHub|Apple Pay|Google Pay)\b/;
test('nothing an investor reads holds a file name, a builder note or another company', () => {
  const words = [...deck.slides.map((s) => JSON.stringify(s)), ...deckNews.map((u) => JSON.stringify(u)), ...LIBRARY.map((d) => JSON.stringify({ ...d, parts: d.parts.map((x) => ({ ...x, source: undefined })) }))];
  for (const w of words) assert.equal(BUILDER.exec(w)?.[0], undefined, w.slice(0, 160));
});
test('the updates are newest first and each says what changed', () => {
  assert.deepEqual(deckNews.map((u) => u.date), deckNews.map((u) => u.date).sort().reverse());
  for (const u of deckNews) assert.ok(u.date && u.summary && u.points.length === 6, u.id);
  assert.ok(deckNews[0]!.date! <= deck.asOf!, 'move the date of the deck with a new release');
});
