import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widgetCsp, widgetHtml } from './widget.ts';

test('the widget may be framed only by the listed https origins', () => {
  assert.match(widgetCsp(['https://alpha.example.test']), /frame-ancestors https:\/\/alpha\.example\.test$/);
  assert.match(widgetCsp([]), /frame-ancestors 'none'$/);
  assert.match(widgetCsp(['http://plain.example.test', "https://x.example.test; script-src *", '*']), /frame-ancestors 'none'$/);
  assert.match(widgetCsp(['https://a.example.test', 'javascript:alert(1)']), /frame-ancestors https:\/\/a\.example\.test$/);
  assert.doesNotMatch(widgetCsp(['https://a.example.test']), /script-src/);
});
test('the widget escapes what a business typed and carries no script', () => {
  const html = widgetHtml({ business: 'Alpha <b>Co</b>', origin: 'https://example.test', offers: [{ id: 'o1', title: '<script>alert(1)</script>', summary: 'Ten "percent" off' }] });
  assert.doesNotMatch(html, /<script/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /target="_top"/);
});
