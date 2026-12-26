import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deck } from '../../content/deck.ts';
import { LIBRARY } from '../../content/investor-library.ts';
import { deckBlocks, docBlocks } from './read-blocks.ts';

test('the app shows every part of a document, and never the source an Admin checks', () => {
  for (const d of LIBRARY) {
    const b = docBlocks(d), all = JSON.stringify(b);
    assert.deepEqual(b.filter((x) => x.t === 'heading').map((x) => x.text), d.parts.map((p) => p.h));
    for (const p of d.parts) { for (const t of [...(p.p ?? []), ...(p.list ?? [])]) assert.ok(all.includes(JSON.stringify(t)), t); if (p.source) assert.ok(!all.includes(p.source), p.source); }
    assert.equal(b.filter((x) => x.t === 'table').length, d.parts.filter((p) => p.table).length);
  }
});
test('the app shows every slide of the pitch deck, with its points, figures and the newest updates', () => {
  const news = [{ id: 'a', title: 'New thing', date: '2026-12-01', summary: '', points: ['It works.'] }], b = deckBlocks(deck, news as never), all = JSON.stringify(b);
  assert.equal(b.filter((x) => x.t === 'heading').length, deck.slides.length);
  for (const s of deck.slides) for (const t of s.kind === 'points' ? s.points : s.kind === 'figures' ? s.figures.map((f) => f.value) : []) assert.ok(all.includes(JSON.stringify(t)), t);
  if (deck.slides.some((s) => s.kind === 'updates')) assert.match(all, /New thing, December 1, 2026: It works\./);
});
