import type { PortalTab } from '@almash/kit/native-app/PortalShell';
import { Stack } from '../nav';
import { Empty, Screen } from '@almash/kit/native-app/ui';
import '../screens/public';

// The public pages slice owns this file: the tabs of its portal. Each tab is a Stack with its root screen.
export const publicTabs: PortalTab[] = [
  { id: 'public', label: 'public pages', render: () => <Stack root={<Screen><Empty title="Coming in this build" /></Screen>} /> }
];
