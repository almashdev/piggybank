#!/usr/bin/env -S node --experimental-strip-types --no-warnings
// Email check: the catalogue and the templates agree, and every template renders in this brand's theme only.
// `node emails/check.mjs --write` also writes emails/preview/<code>.html for a look in the browser.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { TEMPLATES, renderEmail } from './src/templates.ts';
import { BRAND } from './src/brand.ts';
import { privateName } from '../packages/kit/src/seo/private-names.ts';

const here = new URL('.', import.meta.url);
const catalogue = JSON.parse(readFileSync(new URL('catalogue.json', here), 'utf8'));
const problems = [];
const codes = catalogue.map((c) => c.code);
for (const c of Object.keys(TEMPLATES)) if (!codes.includes(c)) problems.push(`${c}: template is not in the catalogue`);
// Other companies' names must never appear in this brand's copy or emails. The names are kept as short hashes so this
// file does not itself list them.
const OTHER_HASHES = new Set(["cfe56ca81012c4b7","4ec559936a17699a","693b6f46f594477c","2e3c9eb89250b6b2","269d2d01997650ff","b20fc9a90fb260ff","0ae98eb13b38d8bb","6d3dace02100a304","ba1f826daa10fbe2"]);
const namesOther = (text) => (text.toLowerCase().match(/[a-z]{4,}/g) ?? []).some((w) => OTHER_HASHES.has(createHash('sha256').update(`brand:${w}`).digest('hex').slice(0, 16)));
for (const row of catalogue) {
  if (!TEMPLATES[row.code]) { problems.push(`${row.code}: in the catalogue but has no template`); continue; }
  const vars = Object.fromEntries(row.vars.map((k) => [k, k === 'bot_url' ? 'https://t.me/ExampleBot' : k === 'link' ? 'https://example.test/account/verify?t=x' : `Sample ${k}`]));
  const r = renderEmail(row.code, vars, { legalEntity: 'Example Co', postalAddress: '1 Example Street', supportEmail: 'support@example.test' }, 'https://example.test/unsubscribe?t=x');
  if (r.category !== row.category) problems.push(`${row.code}: category ${r.category}, catalogue says ${row.category}`);
  if (!r.html.includes(BRAND.pink) || !r.html.includes('Piggy</span>Bank')) problems.push(`${row.code}: the brand theme is missing`);
  if (namesOther(`${r.html} ${r.text} ${r.subject}`)) problems.push(`${row.code}: names another brand`);
  const pn = privateName(`${r.html} ${r.text} ${r.subject}`); if (pn) problems.push(`${row.code}: names an owner: "${pn}"`);
  if (/[\u2014\u2013]/.test(r.html + r.subject)) problems.push(`${row.code}: has a long dash`);
  if (r.subject.length < 5 || r.subject.length > 90) problems.push(`${row.code}: subject length ${r.subject.length}`);
  if (r.text.length < 40) problems.push(`${row.code}: the text part is too short`);
  if (/undefined|null|\[object/.test(r.html + r.text)) problems.push(`${row.code}: an unfilled value`);
  if (row.category === 'marketing' && !r.html.includes('Unsubscribe')) problems.push(`${row.code}: marketing mail needs an unsubscribe link`);
  if (process.argv.includes('--write')) { mkdirSync(new URL('preview/', here), { recursive: true }); writeFileSync(new URL(`preview/${row.code}.html`, here), r.html); }
}
for (const p of problems) console.log(`FAIL ${p}`);
console.log(`${catalogue.length} emails checked, ${problems.length} problems`);
process.exit(problems.length ? 1 : 0);
