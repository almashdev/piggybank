import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('a country has the same name in the app as on the website', () => {
  const names = JSON.parse(readFileSync(new URL('./country-names.json', import.meta.url), 'utf8')) as Record<string, string>, web = new Intl.DisplayNames(['en-CA'], { type: 'region' });
  assert.ok(Object.keys(names).length > 240);
  for (const [code, name] of Object.entries(names)) assert.equal(name, web.of(code));
});
