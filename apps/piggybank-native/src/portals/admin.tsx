import type { PortalTab } from '@almash/kit/native-app/PortalShell';
import { Stack } from '../nav';
import { Empty, Screen } from '@almash/kit/native-app/ui';
import '../screens/admin';

// The Admin slice owns this file: the tabs of its portal. Each tab is a Stack with its root screen.
export const adminTabs: PortalTab[] = [
  { id: 'admin', label: 'Admin', render: () => <Stack root={<Screen><Empty title="Coming in this build" /></Screen>} /> }
];
