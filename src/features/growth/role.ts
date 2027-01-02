// The pages a growth person may open. The database refuses everything else (app.role_door); this only sends them to the right page.
export const GROWTH_HOME = '/staff/growth';
export const GROWTH_MENU: Array<[string, string]> = [['/staff/growth', 'Growth desk'], ['/staff/social', 'Social'], ['/staff/visitors', 'Visitors'], ['/staff/documents', 'PDFs to sign'], ['/staff/agents', 'Agents'], ['/staff/townhall', 'Townhall'], ['/staff/notifications', 'My notifications'], ['/staff/guide', 'Guide'], ['/staff/academy', 'Academy'], ['/staff/bug-reports', 'Bug reports'], ['/staff/passkeys', 'My passkeys']];
const OPEN = [...GROWTH_MENU.map(([h]) => h), '/staff/agreement'];
export const growthMayOpen = (path: string): boolean => OPEN.some((p) => path === p || path.startsWith(`${p}/`));
