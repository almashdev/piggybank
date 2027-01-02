import 'server-only';
import { env } from '@/lib/server/env';
import { call } from '@/lib/db/repo';
import { stageOf } from '@/lib/stage';
import { nightPages, pageFaults, walkFaults, walkLinks, type WalkFault } from './page-faults';
import { seoParts, sitePages } from './seo-grid';
import { self } from './status-checks';

// Once an hour, through the front door like a visitor: do our pages carry only our own scripts, and all their security headers? A script that
// something in between added (a proxy setting, a changed server) can read what a person types or swap a wallet address. What is found fails the
// job, so the Admins get an alert and an email with the page and the cause. The signed-in pay page cannot be opened from here: it has the same
// layout, proxy and headers as these pages.
export const WATCHED = ['/', '/fees', '/concierge', '/account/sign-in', '/sign-in'];
export async function watchPages(): Promise<number> {
  const site = new URL(env.origin()), faults: string[] = [];
  for (const path of WATCHED) {
    const r = await fetch(`${self()}${path}`, { cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(15_000), headers: UA });
    // a browser check of the edge, or a site that is down, is for the status checks to tell
    if (r.status !== 200) continue;
    faults.push(...pageFaults(await r.text(), r.headers, [site.origin, self()], !!process.env.TURNSTILE_SITE_KEY).map((f) => `${path}: ${f}`));
  }
  if (faults.length) throw new Error(`Look at this today: ${[...new Set(faults)].slice(0, 6).join('. ')}.`);
  return WATCHED.length;
}

const UA = { 'user-agent': 'PiggyBankStatusCheck/1.0' };
type Opened = { status: number; html: string; headers: Headers; ms: number };
type Night = { night: string; pos: number; max: number; slow_ms: number; closed: boolean; known: string[] };
// A night's walk is kept in this process: its pages, the page whose links are being opened, and every link that was opened already (true: it works).
// After a restart the list is made again and the walk goes on near the same place.
let walk: { night: string; pages: string[]; own: Set<string>; links: Map<string, boolean>; at?: { path: string; ms: number; faults: WalkFault[]; todo: string[] } } | null = null;
/** Every night between 02:00 and 05:00 in Toronto: every page of the site and a share of the grids, as a visitor gets them (0150). At most four a second and twelve
 *  seconds a minute, so that visitors and the other jobs do not wait for it. Each problem is one To do that closes by itself when it is cured. */
export async function walkPages(pace = 250, room = 12_000): Promise<number> {
  if (stageOf() === 'staging') return 0;   // a test copy is closed to search and may be half built
  const due = await call<Night | null>('page_walk_due');
  if (!due) return 0;
  if (walk?.night !== due.night) {
    const own = (await sitePages()).map((p) => p.path);
    // a page with an open problem is looked at first, every night, so that the problem can close
    walk = { night: due.night, pages: [...new Set([...due.known, ...nightPages(own, await seoParts(), due.night, due.max)])], own: new Set(own), links: new Map() };
  }
  const w = walk, origin = new URL(env.origin()).origin, end = Date.now() + room, pages: Array<{ path: string; ms: number; faults: WalkFault[] }> = [];
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const get = async (path: string): Promise<Opened> => {
    const t = Date.now(), r = await fetch(`${self()}${path}`, { cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(20_000), headers: UA });
    if (r.headers.has('cf-mitigated')) { await r.body?.cancel(); throw new Error('the edge asks for a browser check'); }   // that is not the page
    return { status: r.status, html: await r.text(), headers: r.headers, ms: Date.now() - t };
  };
  const open = async (path: string): Promise<Opened> => {
    await wait(pace);
    const r = await get(path).catch((): Opened => ({ status: 0, html: '', headers: new Headers(), ms: 0 }));
    // no answer at all: the fault of this page only when the rest of the site is up. A site that is down is for the status checks to tell
    if ((r.status === 0 || r.status > 501) && (await get('/api/health')).status !== 200) throw new Error('The site did not answer');
    return r;
  };
  let pos = due.pos, down: unknown;
  try {
    while (pos < w.pages.length && Date.now() < end) {
      const path = w.pages[pos]!, known = due.known.includes(path);
      if (w.at?.path !== path) {
        let p = await open(path), faults = walkFaults(p, due.slow_ms, due.closed);
        // once more after a moment: a fault that is gone by then was a hiccup
        if (faults.some((f) => f.kind === 'status' || f.kind === 'slow')) { await wait(pace * 8); p = await open(path); faults = walkFaults(p, due.slow_ms, due.closed); }
        // a page that left the site since its problem was found is no problem any more; a link to it is
        if ((p.status === 404 || p.status === 410) && known && !w.own.has(path)) faults = [];
        const links = p.status === 200 ? walkLinks(p.html, origin, path) : [];
        // a page of the grids has links to many more of them: ten new ones are enough
        w.at = { path, ms: p.ms, faults, todo: w.own.has(path) || known ? links : [...links.filter((l) => w.links.has(l)), ...links.filter((l) => !w.links.has(l)).slice(0, 10)] };
      }
      while (w.at.todo.length && Date.now() < end) {
        const l = w.at.todo[0]!;
        if (!w.links.has(l)) { let t = await open(l); if (t.status === 0 || t.status >= 400) t = await open(l); w.links.set(l, t.status > 0 && t.status < 400); }
        if (!w.links.get(l)) w.at.faults.push({ kind: 'link', target: l, detail: 'a broken link' });
        w.at.todo.shift();
      }
      if (w.at.todo.length) break;   // its links go on in a minute
      pages.push({ path, ms: w.at.ms, faults: w.at.faults }); w.at = undefined; pos++;
    }
  } catch (e) { down = e; }
  if (pages.length || pos >= w.pages.length) await call('page_walk_store', { p: { night: due.night, pos, end: pos >= w.pages.length, pages } });
  if (down) throw down;
  return pages.length;
}
