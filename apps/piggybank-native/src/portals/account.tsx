import type { PortalDef } from '../shell';
import { CardScreen } from '../screens/account/Card';
import { AccountTransactions } from '../screens/account/AccountTransactions';
import { AccountConcierge } from '../screens/account/AccountConcierge';
import { Updates } from '../screens/account/Updates';
import { More } from '../screens/account/More';
import '../screens/account';

// The My card portal: the card and the money on it, every payment, the concierge, what we sent you, and the rest under More.
export const accountPortal: PortalDef = { id: 'card', label: 'My card', tabs: [
  { id: 'card', label: 'Card', icon: 'card', root: CardScreen, title: 'My card' },
  { id: 'activity', label: 'Payments', icon: 'receipt', root: AccountTransactions, beside: 'Choose a payment to see it here.' },
  { id: 'concierge', label: 'Concierge', icon: 'gift', root: AccountConcierge, beside: { name: 'Support' } },
  { id: 'updates', label: 'Updates', icon: 'bell', root: Updates, beside: 'Choose an update to read it here.' },
  { id: 'more', label: 'More', icon: 'more', root: More, beside: { name: 'Settings' } }
] };
