import type { PortalDef } from '../shell';
import { Investor } from '../screens/investor/Investor';
import { InvestorDocuments } from '../screens/investor/InvestorDocuments';
import { InvestorUpdates } from '../screens/investor/InvestorUpdates';
import '../screens/investor';

// The investor portal: its own sign-in (an emailed link), then Home, Documents and Updates.
export const investorPortal: PortalDef = { id: 'investor', label: 'Investor', tabs: [
  { id: 'home', label: 'Home', icon: 'home', root: Investor, title: 'Investor portal', beside: { name: 'InvestorUpdates' } }, { id: 'documents', label: 'Documents', icon: 'receipt', root: InvestorDocuments, beside: { name: 'InvestorUpdates' } }, { id: 'updates', label: 'Updates', icon: 'bell', root: InvestorUpdates, beside: { name: 'InvestorDocuments' } }
] };
