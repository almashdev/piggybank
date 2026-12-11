import { routeFor } from './staff.ts';

// A tap on a team phone alert: the alert's page (data.url, a site address) is held until the Team portal's Today tab is
// on screen, which opens it (screens/staff/TapOpen.tsx). A page the app has no screen for opens the alerts list.
let pending: string | null = null;
const listeners = new Set<() => void>();

/** The team address in a notification's data, or null when the alert is not a team alert (a cardholder alert opens nothing here). */
export function staffTapUrl(data: unknown): string | null {
  const u = data && typeof data === 'object' ? (data as { url?: unknown }).url : null;
  return typeof u === 'string' && /^\/(staff|admin)(\/|\?|$)/.test(u) ? u : null;
}
export const tapTarget = (url: string) => routeFor(url) ?? routeFor('/staff/alerts');
export function holdTap(url: string): void { pending = url; listeners.forEach((f) => f()); }
export function takeTap(): string | null { const u = pending; pending = null; return u; }
export function onTap(f: () => void): () => void { listeners.add(f); return () => { listeners.delete(f); }; }

/** The Team tab a tapped alert belongs on: its own tab for inbox, chat and leads, Today for the lists that open from Today, More for the rest. */
export function tapTab(url: string): 'today' | 'inbox' | 'chat' | 'leads' | 'more' {
  const page = /^(?:https?:\/\/[^/]+)?\/staff\/([^/?#]+)/.exec(url)?.[1];
  if (page === 'inbox' || page === 'chat' || page === 'leads') return page;
  if (!page || ['todos', 'unanswered', 'alerts', 'live-now', 'notifications', 'visitors'].includes(page)) return 'today';
  return 'more';
}
