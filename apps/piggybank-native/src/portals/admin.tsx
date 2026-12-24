import type { PortalDef } from '../shell';
import { Admin } from '../screens/admin/Admin';
import { AdminCards } from '../screens/admin/AdminCards';
import { AdminSettings } from '../screens/admin/AdminSettings';
import { AdminSocial } from '../screens/admin/AdminSocial';
import '../screens/admin';

// The Admin portal: the overview (with every Admin page in the site's menu order), Cards, Social and Settings as tabs.
export const adminPortal: PortalDef = { id: 'admin', label: 'Admin', tabs: [
  { id: 'overview', label: 'Overview', icon: 'grid', root: Admin }, { id: 'cards', label: 'Cards', icon: 'card', root: AdminCards },
  { id: 'social', label: 'Social', icon: 'sparkle', root: AdminSocial }, { id: 'settings', label: 'Settings', icon: 'gear', root: AdminSettings }
] };
