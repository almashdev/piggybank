import type { PortalTab } from '@almash/kit/native-app/PortalShell';
import { Stack } from '../nav';
import { Admin } from '../screens/admin/Admin';
import { AdminCards } from '../screens/admin/AdminCards';
import { AdminSettings } from '../screens/admin/AdminSettings';
import { AdminSocial } from '../screens/admin/AdminSocial';
import '../screens/admin';

// The Admin portal: the overview (with every Admin page in the site's menu order), Cards, Social and Settings as tabs. Each tab is a Stack, so a
// screen opened from the menu keeps the tab bar and a Back bar.
export const adminTabs: PortalTab[] = [
  { id: 'overview', label: 'Overview', render: () => <Stack root={<Admin />} /> },
  { id: 'cards', label: 'Cards', render: () => <Stack root={<AdminCards />} /> },
  { id: 'social', label: 'Social', render: () => <Stack root={<AdminSocial />} /> },
  { id: 'settings', label: 'Settings', render: () => <Stack root={<AdminSettings />} /> }
];
