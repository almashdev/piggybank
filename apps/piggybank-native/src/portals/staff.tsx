import type { PortalTab } from '@almash/kit/native-app/PortalShell';
import { Stack } from '../nav';
import { Empty, Screen } from '@almash/kit/native-app/ui';
import '../screens/staff';

// The staff slice owns this file: the tabs of its portal. Each tab is a Stack with its root screen.
export const staffTabs: PortalTab[] = [
  { id: 'staff', label: 'staff', render: () => <Stack root={<Screen><Empty title="Coming in this build" /></Screen>} /> }
];
