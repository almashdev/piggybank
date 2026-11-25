import { InvestorFrame, InvestorUpdates } from '@kit/investor/ui.tsx';
import { BUSINESS, investorFeedItems, markNoticesRead, requireInvestor } from '@/server/investor';

export const metadata = { title: 'Updates', robots: { index: false, follow: false } };
export default async function InvestorUpdatesPage() {
  const { me, cookie } = await requireInvestor();
  await markNoticesRead(cookie);
  return <InvestorFrame business={BUSINESS} me={{ ...me, unread: 0 }} current="updates"><InvestorUpdates business={BUSINESS} me={me} feed={investorFeedItems()} /></InvestorFrame>;
}
