import type { PortalTab } from '@almash/kit/native-app/PortalShell';
import { Stack } from '../nav';
import '../screens/staff';
import { Gated } from '../screens/staff/Gated';
import { Staff } from '../screens/staff/Staff';
import { StaffInbox } from '../screens/staff/StaffInbox';
import { StaffChat } from '../screens/staff/StaffChat';
import { StaffLeads } from '../screens/staff/StaffLeads';
import { More } from '../screens/staff/More';
import { TapOpen } from '../screens/staff/TapOpen';

// The staff slice owns this file: the tabs of the Team portal. Each tab is a Stack with its root screen; Gated applies the
// site's layout rules (a new agreement version first, the academy gate) and watches for new alerts. Sign-out is in More.
const tab = (id: string, label: string, root: React.ReactNode): PortalTab => ({ id, label, render: () => <Gated><Stack root={root} /></Gated> });
export const staffTabs: PortalTab[] = [
  tab('today', 'Today', <><TapOpen /><Staff /></>),
  tab('inbox', 'Inbox', <StaffInbox />),
  tab('chat', 'Chat', <StaffChat />),
  tab('leads', 'Leads', <StaffLeads />),
  tab('more', 'More', <More />)
];
