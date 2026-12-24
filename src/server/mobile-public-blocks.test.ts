import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crumbs, htmlBlocks, inline, link, texts } from './mobile-public-blocks.ts';

test('guide html becomes blocks', () => {
  const b = htmlBlocks('<h2>Top up</h2><p>Send <a href="/fees">fees</a> &amp; wait.</p><ul><li>One</li><li>Two</li></ul><ol><li>A</li></ol><blockquote>Note</blockquote><table><tr><th>X</th><th>Y</th></tr><tr><td>1</td><td>2</td></tr></table>');
  assert.deepEqual(b, [
    { t: 'heading', level: 2, text: 'Top up' }, { t: 'text', text: 'Send [fees](/fees) & wait.' },
    { t: 'list', items: ['One', 'Two'] }, { t: 'list', items: ['A'], ordered: true }, { t: 'text', text: 'Note', muted: true }, { t: 'table', head: ['X', 'Y'], rows: [['1', '2']] }]);
});
test('inline links round trip', () => {
  assert.deepEqual(inline(`See ${link('fees', '/fees')}.`), [{ text: 'See ' }, { text: 'fees', path: '/fees' }, { text: '.' }]);
  assert.deepEqual(inline('[x](javascript:alert(1))'), [{ text: '[x](javascript:alert(1))' }]);
});
test('helpers', () => {
  assert.deepEqual(crumbs([['Home', '/'], ['Fees']]), [{ label: 'Home', path: '/' }, { label: 'Fees' }]);
  assert.equal(texts(['a', '', 'b'], true).length, 2);
  assert.equal((texts(['a', 'b'], true)[0] as { lead?: boolean }).lead, true);
});

test('a guide step says its number once: the app counts the steps itself', () => {
  assert.deepEqual(htmlBlocks('<ol class="gd-ol"><li><span class="gd-n" aria-hidden="true">1</span><div class="gd-t">Open Cards.</div></li></ol>'), [{ t: 'list', items: ['Open Cards.'], ordered: true }]);
});
