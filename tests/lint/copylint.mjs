#!/usr/bin/env node
// Copy check for everything a visitor or a staff member reads: no long dashes, no claims the brand may not make
// (legality, identity checks, guarantees, anonymity), no other brand's name, no invented social proof.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const ROOTS = ['src/app', 'src/components', 'src/features', 'emails/src', 'emails/catalogue.json'];
const RULES = [
  [/[\u2014\u2013]/, 'long dash'],
  [/\b(legal in|no id (required|needed)|no kyc|without (id|kyc|verification)|guaranteed|100% (safe|secure|anonymous)|fully anonymous|untraceable|tax[- ]free|risk[- ]free)\b/i, 'a claim this brand may not make'],
  [/\b(trusted by [0-9,]+|[0-9,]+\+? (happy )?(customers|users|cardholders)|rated [0-9.]+ ?(\/|out of) ?5|as seen (on|in))\b/i, 'unverified social proof'],
  [/\b(best|cheapest|lowest fees|#1|number one)\b(?! practice)/i, 'a superlative that needs proof']
];
// Other companies' names must never appear in this brand's copy or emails. The names are kept as short hashes so this
// file does not itself list them.
const OTHER_HASHES = new Set(["cfe56ca81012c4b7","4ec559936a17699a","693b6f46f594477c","2e3c9eb89250b6b2","269d2d01997650ff","b20fc9a90fb260ff","0ae98eb13b38d8bb","6d3dace02100a304","ba1f826daa10fbe2"]);
const namesOther = (text) => (text.toLowerCase().match(/[a-z]{4,}/g) ?? []).some((w) => OTHER_HASHES.has(createHash('sha256').update(`brand:${w}`).digest('hex').slice(0, 16)));
const SKIP = /(\.test\.tsx?$|page\.ts$|guardrails\.ts$|copylint)/;   // page.ts and guardrails.ts hold the forbidden-words lists themselves
const files = [];
const walk = (p) => { const s = statSync(p); if (s.isDirectory()) for (const f of readdirSync(p)) walk(join(p, f)); else if (/\.(tsx?|json|mjs)$/.test(p) && !SKIP.test(p)) files.push(p); };
ROOTS.forEach(walk);
let hits = 0;
for (const f of files) {
  readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
    if (/^\s*(\/\/|\*|\/\*|import )/.test(line)) return;
    if (namesOther(line)) { console.log(`FAIL ${f}:${i + 1}  another brand: ${line.trim().slice(0, 120)}`); hits++; }
    for (const [re, why] of RULES) if (re.test(line)) { console.log(`FAIL ${f}:${i + 1}  ${why}: ${line.trim().slice(0, 120)}`); hits++; }
  });
}
console.log(`${files.length} files checked, ${hits} problems`);
process.exit(hits ? 1 : 0);
