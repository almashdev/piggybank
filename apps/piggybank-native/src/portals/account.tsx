import type { PortalTab } from '@almash/kit/native-app/PortalShell';
import { Stack } from '../nav';
import { CardScreen } from '../screens/account/Card';
import { Updates } from '../screens/account/Updates';
import { Support } from '../screens/account/Support';
import { Settings } from '../screens/account/Settings';
import '../screens/account';

// The customer account slice owns this file: the tabs of the My card portal. Each tab is a Stack with its root screen.
export const accountTabs: PortalTab[] = [
  { id: 'card', label: 'Card', render: () => <Stack root={<CardScreen openSupport={() => {}} />} /> },
  { id: 'updates', label: 'Updates', render: () => <Stack root={<Updates />} /> },
  { id: 'support', label: 'Support', render: () => <Stack root={<Support />} /> },
  { id: 'settings', label: 'Settings', render: () => <Stack root={<Settings />} /> }
];
