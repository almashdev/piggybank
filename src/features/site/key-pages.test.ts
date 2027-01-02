import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { checkMeta } from '@almash/kit/src/seo/meta.ts';
import { FORBIDDEN } from '../seo/page.ts';
import { FIXED_PAGES, SITE } from '../../lib/site.ts';
import { CARD_KINDS, COMPANY, MENU } from '../../components/menu.ts';
import { DATA } from './figures.fixture.ts';
import { KEY_PAGES, OFFER_FAMILIES, keyPageOpen, offerItems, type KeyPage } from './key-pages.ts';

const pages = Object.entries(KEY_PAGES) as Array<[string, KeyPage]>, words = (x: unknown) => JSON.stringify(x);
const linked = new Set([...MENU.flatMap((m) => [m, ...(m.children ?? [])]), ...CARD_KINDS, ...COMPANY].map((l) => l.href));
test('each page exists, is in the page list and is linked from the menu or the footer', () => {
  for (const [p] of pages) { assert.ok(existsSync(new URL(`../../app/(site)${p}/page.tsx`, import.meta.url)), p); assert.ok(FIXED_PAGES.some((f) => f.path === p), p); assert.ok(linked.has(p), `${p} is linked`); }
});
test('titles and descriptions have the right length and are their own', () => {
  for (const [p, k] of pages) assert.deepEqual(checkMeta({ title: `${k.title}${SITE.titleSuffix}`, description: k.description, path: p } as never), [], p);
  assert.equal(new Set(pages.map(([, k]) => k.title)).size, pages.length);
});
test('no page promises hidden payments, legality or a guarantee', () => {
  for (const [p, k] of pages) { const t = words([k, k.doc(DATA)]); assert.doesNotMatch(t, FORBIDDEN, p); assert.doesNotMatch(t, /anonym|undefined|NaN|\bnull\b|[\u2013\u2014]/i, p); }
});
test('the non-KYC page says what is asked, that the issuer may ask for more, and claims no more than that', () => {
  const t = words(KEY_PAGES['/non-kyc-crypto-card'].doc(DATA));
  for (const w of ['email address or your Telegram', 'We do not ask for or store identity documents', 'The card issuer may ask for more', 'It does not hide a payment', 'It does not change the law']) assert.ok(t.includes(w), w);
});
test('the numbers are the live ones', () => {
  const t = words(KEY_PAGES['/crypto-debit-card'].doc({ ...DATA, fee_bps: 350 })); assert.ok(t.includes('3.5%') && !t.includes('4%'));
});
test('every link inside goes to a page of the site', () => {
  const known = new Set(FIXED_PAGES.map((f) => f.path));
  for (const [, k] of pages) for (const s of k.doc(DATA).sections) if (s.link) assert.ok(known.has(s.link.href), s.link.href);
  for (const o of offerItems({ ...DATA, concierge_on: true })) assert.ok(known.has(o.href), o.href);
});
test('with the concierge off, licensing is closed and the bar does not offer either', () => {
  const off = { ...DATA, concierge_on: false };
  assert.equal(keyPageOpen('/licensing', off), false); assert.equal(keyPageOpen('/licensing', { ...DATA, concierge_on: true }), true); assert.equal(keyPageOpen('/fees', off), true);
  assert.deepEqual(offerItems(off).filter((o) => ['/concierge', '/licensing'].includes(o.href)), []);
});
test('every search page family draws the bar, and the bar holds the whole offer', () => {
  for (const p of [...Object.keys(KEY_PAGES), '/tiers', '/vault', '/refer', '/concierge', '/top-up/usdt/trc20/from/x', '/crypto-list/a', '/fees', '/faq', '/spend/usdt', '/spend/usdt/trc20', '/crypto/bitcoin', '/in/portugal', '/compare', '/compare/networks/usdt/a-vs-b', '/guides/which-network-to-use', '/guide', '/alternatives/x']) assert.match(p, OFFER_FAMILIES);
  for (const p of ['/', '/legal/privacy', '/contact', '/account/sign-in']) assert.doesNotMatch(p, OFFER_FAMILIES);
  assert.deepEqual(offerItems({ ...DATA, concierge_on: true }).map((o) => o.href), ['/spend', '/virtual-crypto-card', '/physical-card', '/vault', '/tiers', '/refer', '/concierge', '/licensing']);
  // the shell and the phone app add the bar from this one list, so a page family cannot lose it without one of these lines changing
  assert.match(readFileSync(new URL('../../components/site.tsx', import.meta.url), 'utf8'), /OFFER_FAMILIES\.test\(path\) && <OfferBar/);
  assert.match(readFileSync(new URL('../../server/mobile-public-pages.ts', import.meta.url), 'utf8'), /OFFER_FAMILIES\.test\(p\.path\)/);
});
test('no page repeats the heading of the offer bar', () => {
  for (const k of Object.values(KEY_PAGES)) assert.ok(!k.doc({ ...DATA, concierge_on: true }).sections.some((x) => x.h === 'What you get'), k.title);
});
