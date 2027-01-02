import type { Place } from './links.ts';
// What a growth person sees of the Team portal. The database refuses the rest (app.role_door); this only keeps doors that stay shut off the screen.
export const GROWTH_SCREENS = ['StaffGrowth', 'StaffSocial', 'StaffVisitors', 'StaffAgents', 'StaffDocuments', 'StaffDocumentsItem', 'StaffTownhall', 'StaffPasskeys', 'StaffAcademy', 'StaffAcademyItem', 'StaffGuide', 'StaffAgreement', 'StaffNotifications', 'StaffBug', 'StaffBugReport', 'StaffBugReports'];
/** The roles of a person, the first one first: what they may open is the union. */
export interface Person { role: string; roles?: string[] }
export const rolesOf = (s: Person): string[] => (s.roles?.length ? s.roles : [s.role]);
export const roleWords = (s: Person): string => rolesOf(s).map((r) => r.replace('_', ' ')).join(' and ');
/** The roles a super admin can give, as the site's Team page has them. */
export const ROLE_CHOICES: Array<[string, string]> = [['support', 'Support'], ['growth', 'Growth'], ['support,growth', 'Support and Growth'], ['admin', 'Admin']];
export const mayOpen = (s: Person | undefined, screen: string): boolean => {
  if (s?.role === 'growth') return GROWTH_SCREENS.includes(screen);
  return screen !== 'StaffGrowth' || (!!s && rolesOf(s).some((r) => r === 'growth' || r === 'admin' || r === 'super_admin'));
};
/** A Team link for a growth person lands on one of their own tabs, and on the page only when it is theirs. */
export function growthPlace(p: Extract<Place, { k: 'go' }>): Extract<Place, { k: 'go' }> {
  if (p.portal !== 'team') return p;
  if (!p.name || !mayOpen({ role: 'growth' }, p.name)) return { k: 'go', portal: 'team', tab: 'growth' };
  if (p.name === 'StaffVisitors') return { k: 'go', portal: 'team', tab: 'visitors' };
  if (p.name === 'StaffGrowth' && !p.params?.view) return { k: 'go', portal: 'team', tab: 'growth' };
  return { ...p, tab: p.name === 'StaffGrowth' ? 'growth' : p.name === 'StaffSocial' ? 'social' : 'more' };
}
