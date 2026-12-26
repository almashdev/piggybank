import type { QuickAction } from '@almash/kit/native-app/glance';
// The menu on a long press of the app icon, for the first of the person's roles in this list, four at most. Every path is a place in
// src/links.ts (a test checks that). Freezing needs no PIN, as everywhere, and unfreezing always does.
const a = (id: string, title: string, symbol: string, path: string): QuickAction => ({ id, title, symbol, path });
const inbox = a('inbox', 'Inbox', 'bubble.left', '/staff/inbox'), todos = a('todos', 'To dos', 'checklist', '/staff/todos'), leads = a('leads', 'Leads', 'person', '/staff/leads'), alerts = a('alerts', 'Alerts', 'bell', '/staff/alerts');
export const QUICK: ReadonlyArray<readonly [string, readonly QuickAction[]]> = [
  ['cardholder', [a('freeze', 'Freeze my cards', 'snowflake', '/shortcut/freeze'), a('topup', 'Top up', 'plus.circle', '/account/topup'), a('activity', 'Last payments', 'list.bullet', '/account/transactions'), a('support', 'Support', 'bubble.left', '/account/support')]],
  ['admin', [inbox, a('approvals', 'Approvals', 'key', '/admin/cards'), todos, alerts]],
  ['support', [inbox, todos, leads, alerts]],
  ['growth', [a('growth', 'Growth desk', 'checklist', '/staff/growth'), a('social', 'Social', 'calendar', '/staff/social'), a('visitors', 'Visitors', 'chart.bar', '/staff/visitors')]],
  ['public', [a('how', 'How it works', 'creditcard', '/how-it-works'), a('fees', 'Fees', 'percent', '/fees'), a('sign-in', 'Sign in', 'person', '/account/sign-in')]]
];
/** The roles of this phone, in the order above: a cardholder's own card comes before their work. */
export const quickRoles = (customer: boolean, staff: string | null): string[] => [...(customer ? ['cardholder'] : []), ...(staff ? [staff === 'super_admin' ? 'admin' : staff] : [])];
