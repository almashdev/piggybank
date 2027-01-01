import type { BarAt, BarMap, BarPlan } from '@almash/kit/native-app/bar-map';

// Which buttons stand in the bar at the top of every tab and page (kit native-app/bar-map, REQ-112). What a button does is in
// src/shell.tsx. A button the person does not have (nobody signed in, the chat off) is left out. There is no phone line, so no
// screen has a Call button. Pure: tested in bar-map.test.ts.
const staffTab = { lead: ['portals'], main: ['primary', 'todo', 'alerts', 'search'], more: ['filter', 'page', 'help', 'bug'] };
const staffPage = { main: ['primary', 'filter', 'alerts'], more: ['page', 'todo', 'search', 'help', 'bug'] };
const adminTab = { lead: ['portals'], main: ['primary', 'filter', 'alerts', 'search'], more: ['page', 'todo', 'help', 'bug'] };
const cardTab = { lead: ['portals'], main: ['primary', 'filter', 'help'], more: ['page'] };
const cardPage = { main: ['primary', 'filter', 'help'], more: ['page'] };
const siteTab = { lead: ['portals'], main: ['signin', 'chat', 'search'], more: ['page'] };
const sitePage = { main: ['chat', 'search'], more: ['page', 'signin'] };
const bare = { main: ['primary'], more: ['page'] };
const alone = { lead: ['portals'], main: ['primary'], more: ['page'] };

export const BAR_MAP: BarMap = {
  'explore:home': siteTab, 'explore:crypto': siteTab, 'explore:learn': siteTab, 'explore:play': siteTab, 'explore:more': siteTab,
  'card:card': cardTab, 'card:activity': cardTab, 'card:concierge': cardTab, 'card:updates': cardTab, 'card:more': cardTab,
  'team:today': staffTab, 'team:inbox': staffTab, 'team:chat': staffTab, 'team:leads': staffTab, 'team:more': staffTab,
  'team:growth': staffTab, 'team:social': staffTab, 'team:visitors': staffTab, 'team:agents': staffTab,
  'admin:overview': adminTab, 'admin:cards': adminTab, 'admin:social': adminTab, 'admin:settings': adminTab,
  'investor:home': alone, 'investor:documents': alone, 'investor:updates': alone,
  // the agreement or the academy that must come first: nothing else opens yet
  gate: { main: [], more: ['page'] },
  tab: staffTab,

  '/staff/*': staffPage, '/admin/*': staffPage,
  // a page does not have a button for itself
  '/staff/StaffAlerts': { main: ['todo', 'search'], more: ['page', 'help', 'bug'] }, '/staff/StaffTodos': { main: ['primary', 'alerts'], more: ['page', 'search', 'help', 'bug'] },
  '/staff/StaffSearch': { main: ['alerts', 'todo'], more: ['page', 'help', 'bug'] }, '/staff/StaffGuide': { main: ['alerts', 'todo'], more: ['page', 'search', 'bug'] },
  '/staff/StaffBug': { main: ['alerts', 'todo'], more: ['page', 'search', 'help'] },
  '/account/*': cardPage, '/account/Support': bare,
  '/investor/*': bare,
  '/site/*': sitePage, '/site/Search': { main: ['chat'], more: ['page', 'signin'] }, '/site/Doors': { main: ['chat'], more: ['page', 'search'] },
  page: sitePage
};

/** The same map for a page this wide. On a phone and in one half of a window the title needs the room: three round buttons stand in
 *  the bar there with the way back or the change of portal and the "..." menu, and the rest is in that menu. `lead`: one of them is at the left. */
const first = (p: BarPlan): BarPlan => (p.main.includes('alerts') ? { ...p, main: ['alerts', ...p.main.filter((k) => k !== 'alerts')] } : p);
const narrow = (room: number, waiting: boolean): BarMap => Object.fromEntries(Object.entries(BAR_MAP).map(([k, p]) => [k, { ...(waiting && !k.startsWith('/') ? first(p) : p), room }]));
const NARROW = [[narrow(1, false), narrow(1, true)], [narrow(2, false), narrow(2, true)]] as const;
/** `waiting`: there are unread alerts. On a tab their button then stays in sight, as the menu cannot show their number. */
export const mapFor = (column: number, lead: boolean, waiting = false): BarMap => (column >= 560 ? BAR_MAP : NARROW[lead ? 0 : 1][waiting ? 1 : 0]);

/** Where a screen stands in the map, by its name. */
export function pathOf(name: string): string {
  const area = /^Staff/.test(name) ? 'staff' : /^Admin/.test(name) ? 'admin' : /^(Investor|Partner)/.test(name) ? 'investor' : /^(Account|Updates)|^(Card|Settings|Support)$/.test(name) ? 'account' : 'site';
  return `/${area}/${name}`;
}
/** Whose buttons a screen has: the team's, a cardholder's, the public site's, or none. */
export function sideOf(at: BarAt): 'team' | 'card' | 'site' | null {
  const s = 'tab' in at ? at.tab.split(':')[0] : at.path.split('/')[1];
  return s === 'team' || s === 'admin' || s === 'staff' ? 'team' : s === 'card' || s === 'account' ? 'card' : s === 'explore' || s === 'site' ? 'site' : null;
}
