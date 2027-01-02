import type { PagePart } from '@almash/kit/src/seo/page-files.ts';
import { internalLinks, robotsMeta, titleOf } from '@almash/kit/src/seo/quality.ts';
import { securityHeaders } from '@almash/kit/src/security/csp.ts';

// What is wrong with a page as a visitor gets it (pure): a script that is not ours, a security header that is gone or changed. The rules are what
// src/proxy.ts sends; `origins` are the addresses this site has.
const TURNSTILE = 'https://challenges.cloudflare.com';
const attr = (tag: string, name: string): string | null => { const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag); return m?.[1] ?? m?.[2] ?? m?.[3] ?? null; };
export function pageFaults(html: string, headers: Headers, origins: string[], turnstile: boolean): string[] {
  const out: string[] = [], ours = [...origins, ...(turnstile ? [TURNSTILE] : [])];
  const csp = new Map((headers.get('content-security-policy') ?? '').split(';').map((d) => d.trim().split(/\s+/)).filter((d) => d[0]).map(([k, ...v]) => [k, v]));
  const nonce = csp.get('script-src')?.find((v) => v.startsWith("'nonce-"))?.slice(7, -1);
  if (!csp.size) out.push('the content security policy is gone');
  else {
    const extra = (csp.get('script-src') ?? []).filter((v) => v !== "'self'" && !v.startsWith("'nonce-") && !(turnstile && v === TURNSTILE));
    if (!nonce || extra.length) out.push(`the rule for scripts changed${extra.length ? ` (${extra.join(' ')})` : ''}`);
    for (const [k, want] of [['object-src', "'none'"], ['base-uri', "'none'"], ['form-action', "'self'"], ['frame-ancestors', "'none'"]]) if (csp.get(k)?.join(' ') !== want) out.push(`the rule ${k} changed`);
  }
  for (const [k, want] of Object.entries(securityHeaders())) {
    const got = headers.get(k);
    if (!got) out.push(`the header ${k} is gone`);
    else if (k !== 'Permissions-Policy' && got !== want) out.push(`the header ${k} changed`);
  }
  for (const [tag] of html.matchAll(/<script\b[^>]*>/gi)) {
    if (/json/i.test(attr(tag, 'type') ?? '')) continue;
    const src = attr(tag, 'src');
    if (src === null) { if (!nonce || attr(tag, 'nonce') !== nonce) out.push('a script in the page is not ours'); continue; }
    const at = URL.canParse(src, origins[0]) ? new URL(src, origins[0]).origin : 'an unreadable address';
    if (!ours.includes(at)) out.push(`a script from ${at} is not on the list`);
  }
  return [...new Set(out)];
}

export interface WalkFault { kind: 'status' | 'title' | 'h1' | 'noindex' | 'link' | 'slow'; target?: string; detail: string }
/** What a person or a search engine meets on a page of the sitemap that should not be there. `closed`: the whole site is hidden from search on purpose. */
export function walkFaults(p: { status: number; html: string; headers: Headers; ms: number }, slowMs: number, closed: boolean): WalkFault[] {
  if (p.status !== 200) return [{ kind: 'status', detail: p.status >= 300 && p.status < 400 ? `sends on to another page (${p.status})` : p.status ? `answers ${p.status}` : 'does not answer' }];
  const out: WalkFault[] = [], h1 = (p.html.match(/<h1\b/gi) ?? []).length;
  if (!titleOf(p.html)) out.push({ kind: 'title', detail: 'no title' });
  if (h1 !== 1) out.push({ kind: 'h1', detail: h1 ? `${h1} main headings` : 'no main heading' });
  if (!closed && /\b(noindex|none)\b/i.test(`${robotsMeta(p.html)},${p.headers.get('x-robots-tag') ?? ''}`)) out.push({ kind: 'noindex', detail: 'hidden from search engines' });
  if (p.ms > slowMs) out.push({ kind: 'slow', detail: `takes ${Math.round(p.ms / 1000)} seconds` });
  return out;
}
/** The links of a page to other public pages of this site. What needs a sign-in, answers a program or leads away is left out. */
export const walkLinks = (html: string, origin: string, path: string): string[] => internalLinks(html, origin, path).filter((l) => !/^\/(api|go|r|tg|call|sign|partners|investor|admin|staff|account|sign-in|widget|fake-issuer|_next)(\/|$)/.test(l));
/** The pages of one night: every page of the site's own, then an even share of each part of the grids, another one each night, at most `max`. */
export function nightPages(own: readonly string[], parts: readonly PagePart[], night: string, max: number): string[] {
  const out = new Set(own.slice(0, max)), day = Math.floor(Date.parse(night) / 86_400_000);
  parts.forEach((p, n) => {
    const share = Math.min(p.count, Math.floor((max - out.size) / (parts.length - n))), step = p.count / Math.max(share, 1);
    for (let i = 0; i < share; i++) { const u = p.url(Math.floor(i * step + (day * 7919) % step) % p.count); if (u) out.add(u); }
  });
  return [...out];
}
