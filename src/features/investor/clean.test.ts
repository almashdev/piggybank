import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deck } from '../../content/deck.ts';
import { deckForInvestor, isInternal, updatesForInvestor } from './clean.ts';

const updates = JSON.parse(readFileSync(new URL('../../content/deck-updates.json', import.meta.url), 'utf8'));
test('the deck an investor reads names no file of ours', () => {
  const text = JSON.stringify(deckForInvestor(deck));
  assert.doesNotMatch(text, /docs\/|\.md\b|OPEN_QUESTIONS/);
  // a working note that does get in is taken out, and a plain source stays (the content itself holds none today)
  const noted = { ...deck, slides: [{ ...deck.slides[0]!, note: 'See docs/plan.md', figures: [{ label: 'A', value: '1', source: 'docs/plan.md' }, { label: 'B', value: '2', source: 'our price list' }] }] } as unknown as typeof deck;
  const shown = JSON.stringify(deckForInvestor(noted));
  assert.doesNotMatch(shown, /docs\/|\.md\b/);
  assert.ok(shown.includes('our price list'));
  assert.equal(deckForInvestor(deck).slides.length, deck.slides.length);
});
test('the updates an investor reads carry no working notes, no release code and no bare date line', () => {
  const list = updatesForInvestor(updates);
  assert.ok(list.length >= 4);
  for (const u of list) {
    assert.doesNotMatch(u.title, /^(R\d|Release \d)/);
    assert.doesNotMatch(u.summary, /^(Date:|Built )/);
    for (const p of [u.title, u.summary, ...u.points]) assert.equal(isInternal(p), false, p);
  }
  assert.deepEqual(list.map((u) => u.date), [...list.map((u) => u.date)].sort().reverse());
});
