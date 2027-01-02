import { NextResponse, type NextRequest } from 'next/server';
import { cspHeader, newNonce, securityHeaders } from '@almash/kit/src/security/csp.ts';
import { crossSiteWriteRefused, CROSS_SITE_REFUSAL } from '@almash/kit/src/security/request-guard.ts';
import { createShield, DEFAULT_PORTAL_SEGMENTS } from '@almash/kit/src/security/bot-shield.ts';
import { stageOf } from '@/lib/stage';
import { accountPath } from '@/features/card/links';

// Before every page and route: the crawler shield (portals and filtered views only: every public page is open to search, REQ-112), the cross-site write guard, the nonce CSP and the fixed security
// headers. Webhooks and the tick authenticate themselves (a secret header), so the origin guard lets them through.
const { shield } = createShield({ portalSegments: [...DEFAULT_PORTAL_SEGMENTS, 'partners', 'sign', 'invoice', 'call', 'tg'], queryViewPattern: /^\/(spend|top-up|compare|alternatives)(\/|$)/ });
const SIGNED = ['/api/webhooks/', '/api/tick', '/api/unsubscribe'];
// a test copy of the site (PB_STAGE=staging) is closed to search engines on every answer
const STAGING = stageOf() === 'staging';
// Cardholder pages that open without a session (sign-in and the links that make one). Everything else under /account
// needs the session cookie: no cookie answers a real 307 here, before any page code runs (the page checks the session again).
const ACCOUNT_OPEN = /^\/account\/(sign-in|verify|email|tg|recover|security\/pin)(\/|$)/;
const hasAccountCookie = (req: NextRequest) => !!(req.cookies.get('__Host-pb_acct')?.value || req.cookies.get('pb_acct_dev')?.value);

export function proxy(req: NextRequest) {
  const ua = req.headers.get('user-agent');
  const s = shield(req.method, req.url, ua);
  if (s.kind === 'refuse') return new NextResponse('Not available to crawlers.', { status: 403, headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
  if (s.kind === 'redirect') return NextResponse.redirect(new URL(s.location, req.url), 301);
  // the address the browser used: the Host header (Caddy passes it on), not the container's own listen address
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? req.nextUrl.host;
  if (crossSiteWriteRefused(req.method, `https://${host}${req.nextUrl.pathname}`, req.headers.get('origin'), req.headers.get('sec-fetch-site'), SIGNED)) {
    return new NextResponse(CROSS_SITE_REFUSAL, { status: 403, headers: { 'cache-control': 'no-store' } });
  }
  if ((req.nextUrl.pathname === '/account' || req.nextUrl.pathname.startsWith('/account/')) && !ACCOUNT_OPEN.test(req.nextUrl.pathname) && req.method === 'GET' && !hasAccountCookie(req)) {
    const h = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? req.nextUrl.host;
    const to = new URL('/account/sign-in', `${/^(127\.|localhost)/.test(h) ? 'http' : 'https'}://${h}`);
    const next = accountPath(req.nextUrl.pathname + req.nextUrl.search);
    if (next !== '/account') to.searchParams.set('next', next);
    return NextResponse.redirect(to, 307);
  }
  const nonce = newNonce();
  const dev = process.env.NODE_ENV === 'development';
  // pdf.js draws a PDF to sign: WebAssembly for some pictures in it. The team reaches such a page from any page of its portal without a new load
  const pdf = /^\/(staff|admin|sign\/pdf)(\/|$)/.test(req.nextUrl.pathname);
  let csp = cspHeader(nonce, { wasm: pdf, turnstile: !!process.env.TURNSTILE_SITE_KEY, upgrade: req.nextUrl.protocol === 'https:' });
  if (dev) csp = csp.replace("script-src 'self'", "script-src 'self' 'unsafe-eval'");
  // card details: the reveal screen frames the issuer's own secure view (the fake issuer's is on this site, a live
  // issuer's on its origin, set in ISSUER_DISPLAY_ORIGIN); only that view may be framed, and only by this site
  const reveal = /^\/account\/cards\/[^/]+\/reveal$/.test(req.nextUrl.pathname), display = req.nextUrl.pathname.startsWith('/fake-issuer/');
  if (reveal) csp = csp.replace(/frame-src [^;]+/, `frame-src 'self'${/^https:\/\/[a-z0-9.-]+$/.test(process.env.ISSUER_DISPLAY_ORIGIN ?? '') ? ` ${process.env.ISSUER_DISPLAY_ORIGIN}` : ''}`);
  if (display) csp = csp.replace("frame-ancestors 'none'", "frame-ancestors 'self'");
  // the account's door inside Telegram: Telegram on the web shows it in a frame, and only Telegram may
  const tg = req.nextUrl.pathname === '/tg';
  if (tg) csp = csp.replace("frame-ancestors 'none'", 'frame-ancestors https://web.telegram.org');
  const h = new Headers(req.headers);
  h.set('x-nonce', nonce);
  h.set('x-path', req.nextUrl.pathname);
  h.set('x-method', req.method);
  h.set('content-security-policy', csp);
  const res = NextResponse.next({ request: { headers: h } });
  // the embeddable widget names its own frame rules (only the origins listed for that business); nothing else may be framed
  if (req.nextUrl.pathname.startsWith('/widget/')) { res.headers.set('strict-transport-security', 'max-age=63072000; includeSubDomains; preload'); return res; }
  res.headers.set('content-security-policy', csp);
  for (const [k, v] of Object.entries(securityHeaders())) res.headers.set(k, v);
  if (display) res.headers.set('x-frame-options', 'SAMEORIGIN');
  if (tg) res.headers.delete('x-frame-options');
  // the microphone is for "Speak instead of typing" in the signed-in parts, which a person can reach from any page without a new load
  res.headers.set('permissions-policy', 'camera=(), microphone=(self), geolocation=(), payment=(), usb=()');
  // the page a person asked for before signing in: kept for half an hour, whichever way they sign in (afterSignIn reads it)
  const next = req.nextUrl.pathname === '/account/sign-in' ? accountPath(req.nextUrl.searchParams.get('next')) : '/account';
  if (next !== '/account') res.cookies.set('pb_next', next, { httpOnly: true, sameSite: 'lax', secure: req.nextUrl.protocol === 'https:', path: '/account', maxAge: 1800 });
  const seg = req.nextUrl.pathname.split('/')[1] ?? '';
  if (['admin', 'staff', 'account', 'sign-in', 'api', 'partners', 'sign', 'invoice', 'call', 'r', 'search', 'fake-issuer', 'tg'].includes(seg)) { res.headers.set('x-robots-tag', 'noindex, nofollow'); if (!req.nextUrl.pathname.startsWith('/api/search/')) res.headers.set('cache-control', 'no-store'); }
  if (STAGING) res.headers.set('x-robots-tag', 'noindex, nofollow');
  return res;
}

export const config = { matcher: ['/((?!_next/static|live-map/|_next/image|favicon.ico|icon.svg|icon-|apple-touch-icon.png).*)'] };
