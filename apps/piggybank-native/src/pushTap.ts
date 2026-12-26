import { routeFor } from './staff.ts';

// Where a team address opens in the Team portal (a tapped alert, a link). A page the app has no screen for opens the alerts list.
export const tapTarget = (url: string) => routeFor(url) ?? routeFor('/staff/alerts');
/** The Team tab an address belongs on: its own tab for inbox, chat and leads, Today for the lists that open from Today, More for the rest. */
export function tapTab(url: string): 'today' | 'inbox' | 'chat' | 'leads' | 'more' {
  const page = /^(?:https?:\/\/[^/]+)?\/staff\/([^/?#]+)/.exec(url)?.[1];
  if (page === 'unanswered') return 'inbox';
  if (page === 'inbox' || page === 'chat' || page === 'leads') return page;
  if (!page || ['todos', 'alerts', 'live-now', 'notifications', 'visitors'].includes(page)) return 'today';
  return 'more';
}
