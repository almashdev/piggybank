import type { PortalTab } from '@almash/kit/native-app/PortalShell';
import { Stack } from '../nav';
import { Chrome } from '../screens/public/Chrome';
import { Crypto } from '../screens/public/Crypto';
import { Home } from '../screens/public/Home';
import { LearnHub } from '../screens/public/LearnHub';
import { MoreHub } from '../screens/public/MoreHub';
import { Play } from '../screens/public/Play';
import '../screens/public';

// The public pages slice owns this file: the tabs of the Explore portal. Each tab is a Stack with its root screen, inside the
// site's chrome (cookie notice, chat, links that open the app). The key keeps each tab's stack apart.
const tab = (key: string, root: React.ReactNode) => <Chrome key={key}><Stack key={key} root={root} /></Chrome>;
export const publicTabs: PortalTab[] = [
  { id: 'home', label: 'Home', render: () => tab('home', <Home />) },
  { id: 'crypto', label: 'Crypto', render: () => tab('crypto', <Crypto />) },
  { id: 'learn', label: 'Learn', render: () => tab('learn', <LearnHub />) },
  { id: 'play', label: 'Play', render: () => tab('play', <Play />) },
  { id: 'more', label: 'More', render: () => tab('more', <MoreHub />) }
];
