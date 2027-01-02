// The pages a growth person may open. The database refuses everything else (app.role_door); this only sends them to the right page.
/** What a person may open is the union of their roles; `role` is the first of them (0152). */
export interface Person { role: string; roles?: readonly string[] }
export const rolesOf = (s: Person): readonly string[] => (s.roles?.length ? s.roles : [s.role]);
export const roleWords = (s: Person): string => rolesOf(s).map((r) => r.replace('_', ' ')).join(' and ');
/** The roles a super admin can give, as the door takes them. Admin holds the work of Support and Growth already. */
export const ROLE_CHOICES: Array<[string, string]> = [['support', 'Support'], ['growth', 'Growth'], ['support,growth', 'Support and Growth'], ['admin', 'Admin']];
export const mayGrow = (s: Person): boolean => rolesOf(s).some((r) => r === 'growth' || r === 'admin' || r === 'super_admin');
export const GROWTH_HOME = '/staff/growth';
export const GROWTH_MENU: Array<[string, string]> = [['/staff/growth', 'Growth desk'], ['/staff/social', 'Social'], ['/staff/visitors', 'Visitors'], ['/staff/documents', 'PDFs to sign'], ['/staff/agents', 'Agents'], ['/staff/townhall', 'Townhall'], ['/staff/notifications', 'My notifications'], ['/staff/guide', 'Guide'], ['/staff/academy', 'Academy'], ['/staff/bug-reports', 'Bug reports'], ['/staff/passkeys', 'My passkeys']];
const OPEN = [...GROWTH_MENU.map(([h]) => h), '/staff/agreement'];
export const growthMayOpen = (path: string): boolean => OPEN.some((p) => path === p || path.startsWith(`${p}/`));
