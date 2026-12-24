#!/usr/bin/env node
// Mail sign checks for the sending domain only: SPF, DKIM and DMARC in the public DNS.
// Skipped with a clear message until the domain is live: set MAIL_AUTH_LIVE=on (a repository variable) when the DNS
// records are in place. MAIL_DOMAIN overrides the domain; SES_DKIM_TOKENS lists the three DKIM names Amazon SES gave.
import { Resolver } from 'node:dns/promises';
import { pathToFileURL } from 'node:url';

export const spfOk = (txt) => { const r = txt.filter((t) => /^v=spf1\b/i.test(t)); return r.length === 1 && /include:amazonses\.com/i.test(r[0]) && /[~-]all\s*$/i.test(r[0]); };
export const dmarcOk = (txt) => { const r = txt.filter((t) => /^v=DMARC1\b/i.test(t)); return r.length === 1 && /;\s*p=(quarantine|reject)\b/i.test(r[0]); };
export const dkimOk = (names, token) => names.some((n) => n.replace(/\.$/, '').toLowerCase() === `${token}.dkim.amazonses.com`.toLowerCase());

export async function check({ domain, tokens, live, dns }) {
  if (!live) return { skipped: `Mail sign checks skipped: the sending domain (${domain}) is not live yet. Set MAIL_AUTH_LIVE=on once its DNS records are in place.`, problems: [] };
  const txt = async (n) => (await dns.resolveTxt(n).catch(() => [])).map((x) => x.join(''));
  const problems = [];
  if (!spfOk(await txt(domain))) problems.push(`${domain}: SPF must be one record with include:amazonses.com that ends in ~all or -all`);
  if (!dmarcOk(await txt(`_dmarc.${domain}`))) problems.push(`_dmarc.${domain}: DMARC must be one record with p=quarantine or p=reject`);
  if (!tokens.length) problems.push('SES_DKIM_TOKENS is empty: list the DKIM names from Amazon SES, separated by commas');
  for (const t of tokens) if (!dkimOk(await dns.resolveCname(`${t}._domainkey.${domain}`).catch(() => []), t)) problems.push(`${t}._domainkey.${domain}: the DKIM record does not point at Amazon SES`);
  return { problems };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const domain = (process.env.MAIL_DOMAIN || 'piggybank.cards').trim();
  const r = await check({ domain, live: process.env.MAIL_AUTH_LIVE === 'on', tokens: (process.env.SES_DKIM_TOKENS || '').split(',').map((s) => s.trim()).filter(Boolean), dns: new Resolver({ timeout: 5000, tries: 3 }) });
  if (r.skipped) console.log(r.skipped);
  for (const p of r.problems) console.log(`FAIL ${p}`);
  if (!r.skipped && !r.problems.length) console.log(`${domain}: SPF, DKIM and DMARC are in place.`);
  process.exit(r.problems.length ? 1 : 0);
}
