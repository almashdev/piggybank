import type { Place } from './links.ts';
// What a growth person sees of the Team portal. The database refuses the rest (app.role_door); this only keeps doors that stay shut off the screen.
export const GROWTH_SCREENS = ['StaffGrowth', 'StaffSocial', 'StaffVisitors', 'StaffAgents', 'StaffDocuments', 'StaffDocumentsItem', 'StaffTownhall', 'StaffPasskeys', 'StaffAcademy', 'StaffAcademyItem', 'StaffGuide', 'StaffAgreement', 'StaffNotifications', 'StaffBug', 'StaffBugReport', 'StaffBugReports'];
export const mayOpen = (role: string | undefined, screen: string): boolean => (role === 'growth' ? GROWTH_SCREENS.includes(screen) : screen !== 'StaffGrowth' || role === 'admin' || role === 'super_admin');
/** A Team link for a growth person lands on one of their own tabs, and on the page only when it is theirs. */
export function growthPlace(p: Extract<Place, { k: 'go' }>): Extract<Place, { k: 'go' }> {
  if (p.portal !== 'team') return p;
  if (!p.name || !mayOpen('growth', p.name)) return { k: 'go', portal: 'team', tab: 'growth' };
  if (p.name === 'StaffVisitors') return { k: 'go', portal: 'team', tab: 'visitors' };
  if (p.name === 'StaffGrowth' && !p.params?.view) return { k: 'go', portal: 'team', tab: 'growth' };
  return { ...p, tab: p.name === 'StaffGrowth' ? 'growth' : p.name === 'StaffSocial' ? 'social' : 'more' };
}
