import type { PortalDef } from '../shell';
import '../screens/staff';
import { Gated } from '../screens/staff/Gated';
import { Staff } from '../screens/staff/Staff';
import { StaffInbox } from '../screens/staff/StaffInbox';
import { StaffChat } from '../screens/staff/StaffChat';
import { StaffLeads } from '../screens/staff/StaffLeads';
import { More } from '../screens/staff/More';

// The Team portal. Gated applies the site's layout rules (a new agreement version first, the academy gate) and watches for new alerts.
export const staffPortal: PortalDef = { id: 'team', label: 'Team', wrap: Gated, tabs: [
  { id: 'today', label: 'Today', icon: 'home', root: Staff, beside: { name: 'StaffTodos' } }, { id: 'inbox', label: 'Inbox', icon: 'chat', root: StaffInbox, title: 'Telegram inbox', beside: 'Choose a chat to answer it here.' },
  { id: 'chat', label: 'Chat', icon: 'globe', root: StaffChat, title: 'Website chat', beside: 'Choose a chat to answer it here.' }, { id: 'leads', label: 'Leads', icon: 'users', root: StaffLeads, beside: 'Choose a lead to work it here.' }, { id: 'more', label: 'More', icon: 'more', root: More, beside: { name: 'StaffGuide' } }
] };
