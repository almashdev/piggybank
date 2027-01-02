// Every staff and Admin page in a real browser, for each role, at 375 and 1440: a page error, a hydration error or a layout
// fault (layout-audit.mjs) is a failure. Used by the smoke run and against a held server:
//   node tests/lint/portal-crawl.mjs <sessions.json> [out folder for screenshots] [filter]
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { auditLayout } from './layout-audit.mjs';

export const STAFF_PAGES = ['/staff', '/staff/todos', '/staff/agents', '/staff/alerts', '/staff/live-now', '/staff/townhall', '/staff/inbox', '/staff/inbox?show=all', '/staff/cases', '/staff/disputes', '/staff/documents', '/staff/leads', '/staff/cardholders', '/staff/visitors', '/staff/data-checks', '/staff/shipments', '/staff/reviews',
  '/staff/search?q=amy', '/staff/guide?portal=growth', '/staff/social', '/staff/social?view=plan', '/staff/social?view=answers', '/staff/bug-reports', '/staff/activity', '/staff/notifications', '/staff/passkeys', '/staff/guide', '/staff/academy', '/staff/agreement'];
export const GROWTH_PAGES = [...['week', 'links', 'campaigns', 'greetings', 'profile', 'chatgpt', 'ai', 'community', 'channels', 'search'].map((v) => `/staff/growth?view=${v}`), '/staff/social', '/staff/social?view=answers', '/staff/visitors', '/staff/agents', '/staff/documents', '/staff/guide', '/staff/academy'];
export const ADMIN_PAGES = ['/admin', '/admin/alerts', '/admin/transparency', '/admin/settings', '/admin/settings?q=fee', '/admin/settings?group=_emails', '/admin/settings?group=_interest', '/admin/health', '/admin/self-healing', '/admin/agents', '/admin/audit', '/admin/status', '/admin/usage', '/admin/emails', '/admin/replies', '/admin/telegram', '/admin/documents', '/admin/careers', '/admin/agreements', '/admin/academy',
  '/admin/cards', '/admin/cards?view=approvals', '/admin/cards?view=referrals', '/admin/cards?view=redemptions', '/admin/cards?view=rules', '/admin/cards?view=leaderboard', '/admin/cards?view=broadcasts', '/admin/cards?view=shipments', '/admin/cards/simulator', '/admin/social', '/admin/social?view=plan', '/admin/social?view=new',
  '/admin/social?view=channels', '/admin/social?view=report', '/admin/social?view=paid', '/admin/seo', '/admin/campaigns', '/admin/campaigns?view=greetings', '/admin/referrals', '/admin/referrals?view=payouts', '/admin/concierge', '/admin/games', '/admin/investors', '/admin/deck', '/admin/deck/business-plan', '/admin/deck/forecast', '/admin/deck/features', '/admin/money', '/admin/accounting', '/admin/accounting?view=journal', '/admin/kpis', '/admin/reports', '/admin/books', '/admin/books?view=repeating', '/admin/books?view=invoices', '/admin/books?view=payments', '/admin/books?view=rates', '/admin/books?view=reconcile', '/admin/profit', '/admin/licensing', '/admin/licensing?view=invoices', '/admin/licensing?view=risk', ...GROWTH_PAGES.slice(0, 10)];
const NOISE = /favicon|beacon|ERR_BLOCKED_BY_CLIENT|net::ERR_/;
// the kit's own widgets carry their own small controls; the kit tests them
export const IGNORE = '.sp, nextjs-portal';

export async function openBrowser() {
  const { chromium } = createRequire(import.meta.url)('@playwright/test'), own = process.env.PB_CHROMIUM ?? '/opt/pw-browsers/chromium';
  return chromium.launch(process.env.PB_CHROMIUM || (!existsSync(chromium.executablePath()) && existsSync(own)) ? { executablePath: own } : {});
}
/** Opens each path with the cookies given and returns "path at width: fault" lines. */
export async function crawl({ browser, base, cookies, paths, widths = [375, 1440], out, tag = '' }) {
  const faults = [];
  for (const w of widths) {
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 600 ? 812 : 900 }, reducedMotion: 'reduce' });
    await ctx.addCookies(cookies.map(([name, value]) => (name.startsWith('__Host-') ? { name, value, url: base.replace('http:', 'https:'), secure: true } : { name, value, url: base })));
    const pg = await ctx.newPage();
    let seen = [];
    pg.on('pageerror', (e) => seen.push(`page error: ${String(e.message).slice(0, 200)}`));
    pg.on('console', (m) => { if (m.type() === 'error' && !NOISE.test(m.text())) seen.push(`console error: ${m.text().slice(0, 200)}`); });
    pg.on('response', (r) => { if (r.status() >= 400 && r.url().startsWith(base) && r.request().resourceType() !== 'document') seen.push(`${r.status()} for ${r.url().slice(base.length, base.length + 120)}`); });
    for (const p of paths) {
      seen = [];
      const r = await pg.goto(base + p, { waitUntil: 'load' }).catch((e) => ({ status: () => String(e.message).slice(0, 80) }));
      await pg.waitForTimeout(350);
      if (r?.status() !== 200) seen.push(`answered ${r?.status()}`);
      if (new URL(pg.url()).pathname !== p.split('?')[0]) seen.push(`went to ${new URL(pg.url()).pathname} instead`);   // a sign-in page is not the page asked for
      if (await pg.locator('[data-testid="error-panel"]').count()) seen.push('shows the error panel');
      if ((await pg.locator('h1').count()) !== 1) seen.push(`${await pg.locator('h1').count()} h1`);
      seen.push(...(await auditLayout(pg, { ignore: IGNORE }).catch((e) => [`audit stopped: ${e.message.slice(0, 80)}`])));
      if (out) await pg.screenshot({ path: `${out}/${tag}${p.replace(/^\//, '').replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, 'x').replace(/[^a-z0-9]+/gi, '_').slice(0, 60)}-${w}.png`, fullPage: true });
      faults.push(...seen.map((x) => `${p} at ${w}: ${x}`));
    }
    await ctx.close();
  }
  return faults;
}

/** Runs in the page: the words of an open pop-up that cannot be read on their background (WCAG 4.5 to 1), and an edge outside the window. */
export function popupFaults(sel) {
  const box = [...document.querySelectorAll(sel)].find((e) => e.getClientRects().length); if (!box) return [`${sel} did not open`];
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); cv.canvas.width = cv.canvas.height = 1;
  const rgb = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return cv.getImageData(0, 0, 1, 1).data; };
  const lum = (d) => { const [r, g, b] = [0, 1, 2].map((i) => { const v = d[i] / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const out = [], r = box.getBoundingClientRect();
  if (r.left < 0 || r.top < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push(`${sel} reaches outside the window (${[r.left, r.top, r.right, r.bottom].map(Math.round)})`);
  for (const e of box.querySelectorAll('*')) {
    const words = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').trim(); if (!words || !e.getClientRects().length || e.closest(':disabled')) continue;
    let bg = null; for (let p = e; p && !bg; p = p.parentElement) { const d = rgb(getComputedStyle(p).backgroundColor); if (d[3] > 200) bg = d; }
    const a = lum(rgb(getComputedStyle(e).color)), b = lum(bg ?? [255, 255, 255]), k = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (k < 4.5) out.push(`"${words.slice(0, 40)}" in ${sel} has a contrast of ${k.toFixed(1)}`);
  }
  return out;
}
/** Opens the pop-ups that no page shows by itself: Report a bug, What's new and Guide me, on a phone and on a wide screen. A box that is open from the start has no button (null). */
export async function popups({ browser, base, cookies, path, open, widths = [375, 1440] }) {
  const faults = [];
  for (const w of widths) for (const [button, sel] of open) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 812 }, reducedMotion: 'reduce' });
    await ctx.addCookies(cookies.map(([name, value]) => (name.startsWith('__Host-') ? { name, value, url: base.replace('http:', 'https:'), secure: true } : { name, value, url: base })));
    const pg = await ctx.newPage();
    try {
      await pg.goto(base + path, { waitUntil: 'load' }); await pg.waitForTimeout(500); await pg.keyboard.press('Escape');
      if (button) { const menu = pg.locator('.menu-btn:visible'); if (await menu.count()) await menu.first().click();
      await pg.getByRole('button', { name: button }).and(pg.locator(':visible')).first().click({ timeout: 4000 }); await pg.waitForTimeout(500); }
      else await pg.locator(sel).first().scrollIntoViewIfNeeded();
      faults.push(...(await pg.evaluate(popupFaults, sel)).map((x) => `${path} at ${w}: ${x}`));
    } catch (e) { faults.push(`${path} at ${w}: ${sel}: ${String(e.message).split('\n')[0]}`); }
    await ctx.close();
  }
  return faults;
}
export const STAFF_POPUPS = [[/report a bug/i, '.akbr-dialog'], [/what.s new/i, '.aknew__card'], [/guide me/i, '.gm-menu']];

if (import.meta.url === `file://${process.argv[1]}`) {
  const s = JSON.parse(readFileSync(process.argv[2], 'utf8')), out = process.argv[3], only = process.argv[4] ? new RegExp(process.argv[4]) : /./, widths = process.env.WIDTHS?.split(',').map(Number);
  if (out) mkdirSync(out, { recursive: true });
  const browser = await openBrowser();
  const paths = [...STAFF_PAGES, ...(process.env.STAFF_ONLY ? [] : ADMIN_PAGES), ...(process.env.MORE?.split(' ') ?? [])].filter((p) => only.test(p));
  const f = await crawl({ browser, base: s.base, cookies: Object.entries(s.staff), paths, out, tag: process.env.TAG ?? '', ...(widths ? { widths } : {}) });
  console.log(f.join('\n')); console.log(`${paths.length} pages, ${f.length} faults`);
  await browser.close();
}
