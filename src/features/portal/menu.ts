// The portal menu as data: groups by the job a person came to do. `admin` items show for Admins, `sup` for the super admin.
// `count` names a number of app._menu_counts. Shared by the side menu, the phone menu and the search dialog. Unit tested.
import { GROWTH_MENU } from '../growth/role.ts';
export interface MenuItem { h: string; n: string; admin?: boolean; sup?: boolean; staffOnly?: boolean; count?: 'inbox' | 'cases' | 'disputes' | 'leads' | 'todos' | 'approvals'; w?: string }
export interface MenuGroup { key: string; n: string; items: MenuItem[] }
export const MENU: MenuGroup[] = [
  { key: 'today', n: 'Today', items: [{ h: '/staff', n: 'Today', w: 'work list dashboard numbers' }, { h: '/staff/todos', n: 'To do', count: 'todos' }, { h: '/staff/alerts', n: 'Alerts' }, { h: '/staff/live-now', n: 'Live now', w: 'visitors online' }, { h: '/staff/townhall', n: 'Townhall', w: 'team meeting agenda video' }] },
  { key: 'inbox', n: 'Inbox', items: [{ h: '/staff/inbox', n: 'Inbox', count: 'inbox', w: 'telegram website chat support unanswered messages' }, { h: '/staff/cases', n: 'Cases', count: 'cases', w: 'freeze funds review' }, { h: '/staff/disputes', n: 'Disputes', count: 'disputes', w: 'chargeback' }, { h: '/staff/reviews', n: 'Reviews' }, { h: '/admin/replies', n: 'Saved replies', admin: true, w: 'templates answers' }, { h: '/admin/telegram', n: 'Telegram bot', admin: true, w: 'groups commands profile' }] },
  { key: 'people', n: 'People', items: [{ h: '/staff/leads', n: 'Leads', count: 'leads', w: 'hot' }, { h: '/staff/cardholders', n: 'Cardholders', w: 'customers accounts' }, { h: '/staff/visitors', n: 'Visitors' }, { h: '/staff/data-checks', n: 'Data checks' }] },
  { key: 'cards', n: 'Cards', items: [{ h: '/admin/cards', n: 'Cards', admin: true, w: 'tiers rewards referrals' }, { h: '/admin/cards?view=approvals', n: 'Approvals', admin: true, count: 'approvals', w: 'second admin' }, { h: '/staff/shipments', n: 'Physical cards', w: 'shipping' }, { h: '/admin/concierge', n: 'Concierge', admin: true, w: 'businesses offers payments' }, { h: '/admin/status', n: 'Status page', admin: true, w: 'incident' }] },
  { key: 'growth', n: 'Growth', items: [{ h: '/staff/growth', n: 'Growth desk', admin: true, w: 'links holidays community chatgpt channels' }, { h: '/staff/social', n: 'Social', staffOnly: true }, { h: '/admin/social', n: 'Social', admin: true, w: 'posts calendar approval' }, { h: '/admin/campaigns', n: 'Campaigns', admin: true, w: 'newsletter email marketing' }, { h: '/admin/seo', n: 'SEO and facts', admin: true, w: 'search console redirects' }, { h: '/admin/referrals', n: 'Referral partners', admin: true }, { h: '/admin/games', n: 'Prize game', admin: true }, { h: '/admin/careers', n: 'Careers', admin: true, w: 'applicants interviews hiring' }] },
  { key: 'money', n: 'Money', items: [{ h: '/admin/money', n: 'Tax, codes and invoices', admin: true, w: 'promo code' }, { h: '/admin/accounting', n: 'Accounting', admin: true, w: 'books ledger' }, { h: '/admin/books', n: 'Bills and rates', admin: true, w: 'receipts exchange reconcile' }, { h: '/admin/profit', n: 'Profit', admin: true, w: 'margin' }, { h: '/admin/licensing', n: 'Licensing', admin: true, w: 'licensees plans keys invoices' }, { h: '/admin/kpis', n: 'KPIs', admin: true }, { h: '/admin/reports', n: 'Reports', admin: true }, { h: '/admin/investors', n: 'Investors', admin: true }, { h: '/admin/deck', n: 'Investor deck', admin: true }] },
  { key: 'system', n: 'System', items: [{ h: '/admin', n: 'Overview', admin: true, w: 'health strip' }, { h: '/admin/settings', n: 'Settings', admin: true }, { h: '/admin/staff', n: 'Team', admin: true, sup: true, w: 'invite roles' }, { h: '/admin/documents', n: 'Documents to sign', admin: true, w: 'agreement contract signature pdf' }, { h: '/admin/agreements', n: 'Staff agreements', admin: true }, { h: '/admin/academy', n: 'Academy setup', admin: true }, { h: '/admin/emails', n: 'Emails', admin: true }, { h: '/admin/health', n: 'Health and owner steps', admin: true, w: 'jobs' }, { h: '/admin/self-healing', n: 'Self-healing', admin: true }, { h: '/admin/usage', n: 'Usage', admin: true }, { h: '/admin/audit', n: 'Audit log', admin: true }] },
  { key: 'help', n: 'Help and you', items: [{ h: '/staff/guide', n: 'Guide' }, { h: '/staff/academy', n: 'Academy' }, { h: '/staff/bug-reports', n: 'Bug reports' }, { h: '/staff/activity', n: 'Activity' }, { h: '/staff/notifications', n: 'My notifications' }, { h: '/staff/passkeys', n: 'My passkeys', w: 'finger face device sign in' }] }
];
/** What one role sees, empty groups left out. */
export function menuFor(role: string): MenuGroup[] {
  if (role === 'growth') return [{ key: 'today', n: 'Growth', items: GROWTH_MENU.map(([h, n]) => ({ h, n })) }];   // a growth person has a desk of their own
  const admin = role === 'admin' || role === 'super_admin';
  return MENU.map((g) => ({ ...g, items: g.items.filter((i) => (i.staffOnly ? !admin : (!i.admin || admin) && (!i.sup || role === 'super_admin'))) })).filter((g) => g.items.length);
}
/** The one item the page belongs to: the same address first (view included), then the longest address above it. */
export function currentItem(groups: MenuGroup[], path: string, query = ''): string | null {
  const all = groups.flatMap((g) => g.items.map((i) => i.h));
  const view = new URLSearchParams(query).get('view');
  if (view && all.includes(`${path}?view=${view}`)) return `${path}?view=${view}`;
  const up = all.filter((h) => !h.includes('?') && (h === path || (h !== '/staff' && h !== '/admin' && path.startsWith(`${h}/`))));
  return up.sort((a, b) => b.length - a.length)[0] ?? null;
}
