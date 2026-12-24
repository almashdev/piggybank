#!/usr/bin/env -S node --experimental-strip-types --no-warnings
// Email check: the catalogue and the templates agree, and every template renders in this brand's theme only, with its
// links on the configured site, its security line and a complete text part.
// `node emails/check.mjs --write` also writes emails/preview/<code>.html for a look in the browser.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { TEMPLATES, renderEmail } from './src/templates.ts';
import { BRAND, SAFE } from './src/brand.ts';
import { SAMPLES } from './src/samples.ts';
import { privateName } from '@almash/kit/src/seo/private-names.ts';

const here = new URL('.', import.meta.url);
const catalogue = JSON.parse(readFileSync(new URL('catalogue.json', here), 'utf8'));
const problems = [];
const codes = catalogue.map((c) => c.code);
for (const c of Object.keys(TEMPLATES)) if (!codes.includes(c)) problems.push(`${c}: template is not in the catalogue`);
// Other companies' names must never appear in this brand's copy or emails. The names are kept as short hashes so this
// file does not itself list them.
const OTHER_HASHES = new Set(["cfe56ca81012c4b7","4ec559936a17699a","693b6f46f594477c","2e3c9eb89250b6b2","269d2d01997650ff","b20fc9a90fb260ff","0ae98eb13b38d8bb","6d3dace02100a304","ba1f826daa10fbe2"]);
const namesOther = (text) => (text.toLowerCase().match(/[a-z]{4,}/g) ?? []).some((w) => OTHER_HASHES.has(createHash('sha256').update(`brand:${w}`).digest('hex').slice(0, 16)));
// A staging address, so a link fixed to the live site shows up as a failure.
const SITE = 'https://staging.example.test';
const FACTS = { site: SITE, legalEntity: 'Example Co', postalAddress: '1 Example Street', supportEmail: 'support@example.test' };
const NO_SAFE = new Set(['account_deletion_done']); // the account is gone: there is nothing left to protect
for (const row of catalogue) {
  if (!TEMPLATES[row.code]) { problems.push(`${row.code}: in the catalogue but has no template`); continue; }
  for (const k of row.vars) if (!(k in SAMPLES) && !(k in (SAMPLES[row.code] ?? {}))) problems.push(`${row.code}: emails/src/samples.ts has no sample for "${k}"`);
  const vars = Object.fromEntries(row.vars.map((k) => [k, SAMPLES[row.code]?.[k] ?? SAMPLES[k]]));
  for (const [kind, x] of [['full', vars], ['empty', {}]]) {
    const bad = (m) => problems.push(`${row.code}${kind === 'empty' ? ' (no values)' : ''}: ${m}`);
    const r = renderEmail(row.code, x, FACTS, `${SITE}/unsubscribe?t=x`);
    if (/undefined|null|\[object|NaN/.test(r.html + r.text)) bad('an unfilled value');
    if (/[\u2014\u2013]/.test(r.html + r.subject)) bad('has a long dash');
    if (kind === 'empty') continue;
    if (r.category !== row.category) bad(`category ${r.category}, catalogue says ${row.category}`);
    if (!r.html.includes(BRAND.pink) || !r.html.includes(`src="${SITE}${BRAND.logo}"`) || !r.html.includes(`alt="${BRAND.name}"`)) bad('the brand theme or the logo with its text is missing');
    if (namesOther(`${r.html} ${r.text} ${r.subject}`)) bad('names another brand');
    const pn = privateName(`${r.html} ${r.text} ${r.subject}`); if (pn) bad(`names an owner: "${pn}"`);
    if (r.subject.length < 5 || r.subject.length > 90) bad(`subject length ${r.subject.length}`);
    for (const [, href] of r.html.matchAll(/(?:href|src)="([^"]*)"/g)) if (!href.startsWith(`${SITE}/`) && href !== SITE && !href.startsWith('https://t.me/')) bad(`a link leaves the configured site: ${href}`);
    if (r.html.includes(BRAND.site)) bad('a link is fixed to the live site');
    if (/^(cardholder|business admin)/.test(row.to) && !NO_SAFE.has(row.code) && !(r.html.includes(SAFE) && r.text.includes(SAFE))) bad('an account email without the security line');
    if (!/You get this/.test(r.text) || !r.text.includes(FACTS.supportEmail) || !r.text.includes(FACTS.postalAddress)) bad('the text part lacks the reason, the support address or the company line');
    for (const [, label, href] of r.html.matchAll(/<a href="([^"]*)" style="display:inline-block[^>]*>([^<]*)</g)) if (!r.text.includes(label.replace(/&amp;/g, '&')) || !r.text.includes(href)) bad('the text part lacks a button');
    const h1 = r.html.match(/<h1[^>]*>([^<]*)</)?.[1] ?? ''; if (!h1 || /^[a-z]/.test(h1)) bad(`the heading starts in lower case or is missing: "${h1}"`);
    for (const k of row.vars) { const s = String(x[k]); if (s.includes('\n') && !new RegExp(`${s.split('\n')[0].replace(/^- /, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(<br>|</li>|</p>)`).test(r.html)) bad(`the line breaks of "${k}" are lost`); }
    if (row.vars.includes('stop_link') && !r.html.includes('Stop these emails')) bad('a subscription email needs a stop link');
    if (row.category === 'marketing' && !(r.html.includes('Unsubscribe') && r.text.includes('Unsubscribe'))) bad('marketing mail needs an unsubscribe link');
    if (process.argv.includes('--write')) { mkdirSync(new URL('preview/', here), { recursive: true }); writeFileSync(new URL(`preview/${row.code}.html`, here), r.html); }
  }
}
for (const p of problems) console.log(`FAIL ${p}`);
console.log(`${catalogue.length} emails checked, ${problems.length} problems`);
process.exit(problems.length ? 1 : 0);
