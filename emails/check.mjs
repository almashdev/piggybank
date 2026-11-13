#!/usr/bin/env -S node --experimental-strip-types --no-warnings
// Email check: the catalogue and the templates agree, and every template renders in this brand's theme only.
// `node emails/check.mjs --write` also writes emails/preview/<code>.html for a look in the browser.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { TEMPLATES, renderEmail } from './src/templates.ts';
import { BRAND } from './src/brand.ts';

const here = new URL('.', import.meta.url);
const catalogue = JSON.parse(readFileSync(new URL('catalogue.json', here), 'utf8'));
const problems = [];
const codes = catalogue.map((c) => c.code);
for (const c of Object.keys(TEMPLATES)) if (!codes.includes(c)) problems.push(`${c}: template is not in the catalogue`);
const OTHER = /carma|almash|zillions|cleanguys|adrunners|tokenrocket|boook|buyback/i;
for (const row of catalogue) {
  if (!TEMPLATES[row.code]) { problems.push(`${row.code}: in the catalogue but has no template`); continue; }
  const vars = Object.fromEntries(row.vars.map((k) => [k, k === 'bot_url' ? 'https://t.me/ExampleBot' : `Sample ${k}`]));
  const r = renderEmail(row.code, vars, { legalEntity: 'Example Co', postalAddress: '1 Example Street', supportEmail: 'support@example.test' }, 'https://example.test/unsubscribe?t=x');
  if (r.category !== row.category) problems.push(`${row.code}: category ${r.category}, catalogue says ${row.category}`);
  if (!r.html.includes(BRAND.pink) || !r.html.includes('Piggy</span>Bank')) problems.push(`${row.code}: the brand theme is missing`);
  if (OTHER.test(r.html) || OTHER.test(r.text) || OTHER.test(r.subject)) problems.push(`${row.code}: names another brand`);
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
