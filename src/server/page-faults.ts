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
