import type { PortalTab } from '@almash/kit/native-app/PortalShell';
import { Stack } from '../nav';
import { Investor } from '../screens/investor/Investor';
import { InvestorDocuments } from '../screens/investor/InvestorDocuments';
import { InvestorUpdates } from '../screens/investor/InvestorUpdates';
import '../screens/investor';

// The investor portal: its own sign-in (an emailed link), then Home, Documents and Updates. Referral partners open their page from the sign-in screen.
export const investorTabs: PortalTab[] = [
  { id: 'home', label: 'Home', render: () => <Stack root={<Investor />} /> },
  { id: 'documents', label: 'Documents', render: () => <Stack root={<InvestorDocuments />} /> },
  { id: 'updates', label: 'Updates', render: () => <Stack root={<InvestorUpdates />} /> }
];
