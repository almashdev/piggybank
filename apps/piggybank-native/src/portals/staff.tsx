import type { PortalDef } from '../shell';
import '../screens/staff';
import { Gated } from '../screens/staff/Gated';
import { Staff } from '../screens/staff/Staff';
import { StaffInbox } from '../screens/staff/StaffInbox';
import { StaffChat } from '../screens/staff/StaffChat';
import { StaffGrowth } from '../screens/staff/StaffGrowth';
import { StaffLeads } from '../screens/staff/StaffLeads';
import { StaffSocial } from '../screens/staff/StaffSocial';
import { StaffVisitors } from '../screens/staff/StaffVisitors';
import { StaffAgents } from '../screens/staff/StaffAgents';
import { More } from '../screens/staff/More';

// The Team portal. Gated applies the site's layout rules (a new agreement version first, the academy gate) and watches for new alerts.
export const staffPortal: PortalDef = { id: 'team', label: 'Team', wrap: Gated, tabs: [
  { id: 'today', label: 'Today', icon: 'home', root: Staff, beside: { name: 'StaffTodos' } }, { id: 'inbox', label: 'Inbox', icon: 'chat', root: StaffInbox, beside: 'Choose a conversation to answer it here.' },
  { id: 'chat', label: 'Chat', icon: 'globe', root: StaffChat, title: 'Website chat', beside: 'Choose a chat to answer it here.' }, { id: 'leads', label: 'Leads', icon: 'users', root: StaffLeads, beside: 'Choose a lead to work it here.' }, { id: 'more', label: 'More', icon: 'more', root: More, beside: { name: 'StaffGuide' } }
] };

/** The Team portal of a growth person: the pages that role may open, like the site's menu for it. */
export const growthPortal: PortalDef = { id: 'team', label: 'Team', wrap: Gated, tabs: [
  { id: 'growth', label: 'Growth', icon: 'grid', root: StaffGrowth, title: 'Growth desk' }, { id: 'social', label: 'Social', icon: 'sparkle', root: StaffSocial }, { id: 'visitors', label: 'Visitors', icon: 'chart', root: StaffVisitors },
  { id: 'agents', label: 'Agents', icon: 'users', root: StaffAgents }, { id: 'more', label: 'More', icon: 'more', root: More, beside: { name: 'StaffGuide' } }
] };
