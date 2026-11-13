#!/usr/bin/env node
// Copy check for everything a visitor or a staff member reads: no long dashes, no claims the brand may not make
// (legality, identity checks, guarantees, anonymity), no other brand's name, no invented social proof.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOTS = ['src/app', 'src/components', 'src/features', 'emails/src', 'emails/catalogue.json'];
const RULES = [
  [/[\u2014\u2013]/, 'long dash'],
  [/\b(legal in|no id (required|needed)|no kyc|without (id|kyc|verification)|guaranteed|100% (safe|secure|anonymous)|fully anonymous|untraceable|tax[- ]free|risk[- ]free)\b/i, 'a claim this brand may not make'],
  [/\b(carmacars|almash|zillions|cleanguys|adrunners|tokenrocket|boook|buyback)\b/i, 'another brand'],
  [/\b(trusted by [0-9,]+|[0-9,]+\+? (happy )?(customers|users|cardholders)|rated [0-9.]+ ?(\/|out of) ?5|as seen (on|in))\b/i, 'unverified social proof'],
  [/\b(best|cheapest|lowest fees|#1|number one)\b(?! practice)/i, 'a superlative that needs proof']
];
const SKIP = /(\.test\.tsx?$|page\.ts$|copylint)/;   // page.ts holds the forbidden-words list itself
const files = [];
const walk = (p) => { const s = statSync(p); if (s.isDirectory()) for (const f of readdirSync(p)) walk(join(p, f)); else if (/\.(tsx?|json|mjs)$/.test(p) && !SKIP.test(p)) files.push(p); };
ROOTS.forEach(walk);
let hits = 0;
for (const f of files) {
  readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
    if (/^\s*(\/\/|\*|\/\*|import )/.test(line)) return;
    for (const [re, why] of RULES) if (re.test(line)) { console.log(`FAIL ${f}:${i + 1}  ${why}: ${line.trim().slice(0, 120)}`); hits++; }
  });
}
console.log(`${files.length} files checked, ${hits} problems`);
process.exit(hits ? 1 : 0);
