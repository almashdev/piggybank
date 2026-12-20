import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('the portal tiles show three a row on a phone', () => {
  const css = readFileSync(new URL('./globals.css', import.meta.url), 'utf8');
  const m = css.match(/@media \(max-width: 39\.99rem\) \{ \.tiles \{[^}]*\}/);
  assert.ok(m, 'phone rule for .tiles');
  assert.ok(m[0].includes('repeat(3, minmax(0, 1fr))'));
});

test('live refresh waits while the error panel is shown', () => {
  const live = readFileSync(new URL('../components/client.tsx', import.meta.url), 'utf8');
  const panel = readFileSync(new URL('../lib/client-error/Recover.tsx', import.meta.url), 'utf8');
  assert.ok(live.includes(`!document.querySelector('[data-testid="error-panel"]')) router.refresh()`), 'Live skips its refresh on an error panel');
  assert.ok(panel.includes('data-testid="error-panel"'), 'the error panel carries the marker');
});
