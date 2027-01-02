// REQ-086: the ten answer pages say only what the live figures and the other pages say, and every link opens.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { answerProblems } from '@almash/kit/answers';
import { FORBIDDEN } from '../seo/page.ts';
import { FIXED_PAGES, SITE } from '../../lib/site.ts';
import { APP_PATHS } from '../../lib/native/shell.ts';
import { DATA } from './figures.fixture.ts';
import { KEY_PAGES } from './key-pages.ts';
import { TITLES } from './product.ts';
import { answerPages } from './answers.ts';

const GUIDES = ['how-the-card-fee-works', 'which-network-to-use', 'sent-on-the-wrong-network', 'why-a-card-payment-is-declined', 'refunds-and-disputes', 'lost-or-stolen-card', 'card-tiers-explained', 'using-the-concierge'];
test('ten questions, each page well formed, with the figures and before the database has answered', () => {
  for (const d of [DATA, null]) { const l = answerPages(d); assert.equal(l.length, 10); assert.deepEqual(answerProblems(SITE, l), []); }
});
test('the addresses are the same with and without figures, so no page comes and goes', () => {
  assert.deepEqual(answerPages(null).map((a) => [a.slug, a.title, a.description]), answerPages(DATA).map((a) => [a.slug, a.title, a.description]));
});
test('a changed setting changes the answer, and no figure is typed in', () => {
  const t = JSON.stringify(answerPages({ ...DATA, fee_bps: 350, dispute_days: 77, lock_min: 11 })); for (const w of ['3.5%', '77 days', '11 minutes']) assert.ok(t.includes(w), w); assert.doesNotMatch(t, /\b4%|120 days|15 minutes/);
  assert.doesNotMatch(JSON.stringify(answerPages(null).map((a) => [a.answer, a.parts])), /\d%|\$1,|\d+ (days|hours|minutes)/);
});
test('no claim about the law, a guarantee or a hidden payment', () => {
  for (const d of [DATA, null]) for (const a of answerPages(d)) { const t = JSON.stringify(a); assert.doesNotMatch(t, FORBIDDEN, a.slug); assert.doesNotMatch(t, /anonym|undefined|NaN|\bnull\b/i, a.slug); }
});
test('every link opens a page of the site, and no title is used twice', () => {
  const known = new Set([...FIXED_PAGES.map((p) => p.path), ...GUIDES.map((g) => `/guides/${g}`)]);
  for (const a of answerPages(DATA)) for (const [label, href] of a.links) assert.ok(known.has(href), `${a.slug}: ${label} ${href}`);
  const titles = [...Object.values(KEY_PAGES).map((k) => k.title), ...Object.values(TITLES).map((x) => x.title)] as string[]; for (const a of answerPages(DATA)) assert.ok(!titles.includes(a.title), a.title);
});
test('the pages exist and open in the phone app', () => {
  for (const f of ['page.tsx', '[slug]/page.tsx']) assert.ok(existsSync(new URL(`../../app/(site)/answers/${f}`, import.meta.url)), f);
  for (const p of ['/answers', '/answers/*']) assert.ok((APP_PATHS as readonly string[]).includes(p), p);
});
