import 'server-only';
import { env } from '@/lib/server/env';
import { pageFaults } from './page-faults';
import { self } from './status-checks';

// Once an hour, through the front door like a visitor: do our pages carry only our own scripts, and all their security headers? A script that
// something in between added (a proxy setting, a changed server) can read what a person types or swap a wallet address. What is found fails the
// job, so the Admins get an alert and an email with the page and the cause. The signed-in pay page cannot be opened from here: it has the same
// layout, proxy and headers as these pages.
export const WATCHED = ['/', '/fees', '/concierge', '/account/sign-in', '/sign-in'];
export async function watchPages(): Promise<number> {
  const site = new URL(env.origin()), faults: string[] = [];
  for (const path of WATCHED) {
    const r = await fetch(`${self()}${path}`, { cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(15_000), headers: { 'user-agent': 'PiggyBankStatusCheck/1.0' } });
    // a browser check of the edge, or a site that is down, is for the status checks to tell
    if (r.status !== 200) continue;
    faults.push(...pageFaults(await r.text(), r.headers, [site.origin, self()], !!process.env.TURNSTILE_SITE_KEY).map((f) => `${path}: ${f}`));
  }
  if (faults.length) throw new Error(`Look at this today: ${[...new Set(faults)].slice(0, 6).join('. ')}.`);
  return WATCHED.length;
}
