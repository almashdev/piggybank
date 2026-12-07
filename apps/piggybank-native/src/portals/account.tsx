import type { PortalTab } from '@almash/kit/native-app/PortalShell';
import { Stack } from '../nav';
import { CardScreen } from '../screens/account/Card';
import { AccountTransactions } from '../screens/account/AccountTransactions';
import { AccountConcierge } from '../screens/account/AccountConcierge';
import { Updates } from '../screens/account/Updates';
import { More } from '../screens/account/More';
import '../screens/account';

// The My card portal: Card (your money and cards), Activity (payments; top-up and rewards open from it), Concierge,
// Updates, and More (security, referral, tier, business, cases, support, settings). Each tab is a Stack with its root screen.
export const accountTabs: PortalTab[] = [
  { id: 'card', label: 'Card', render: () => <Stack root={<CardScreen />} /> },
  { id: 'activity', label: 'Activity', render: () => <Stack root={<AccountTransactions />} /> },
  { id: 'concierge', label: 'Concierge', render: () => <Stack root={<AccountConcierge />} /> },
  { id: 'updates', label: 'Updates', render: () => <Stack root={<Updates />} /> },
  { id: 'more', label: 'More', render: () => <Stack root={<More />} /> }
];
