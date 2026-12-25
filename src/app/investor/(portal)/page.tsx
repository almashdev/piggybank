import { shownKinds } from '@almash/kit/src/investor/library.ts';
import { InvestorDashboard, InvestorFrame, WhatsNewFeed } from '@almash/kit/src/investor/ui.tsx';
import { ReadingList } from '@/features/investor/Library';
import { BUSINESS, investorFeedItems, readLibrary, requireInvestor } from '@/server/investor';

export default async function InvestorHome() {
  const { me, cookie } = await requireInvestor();
  const library = await readLibrary(cookie);
  // without an uploaded file the documents on the site are the library: no "being prepared" note above them
  if (!shownKinds(library).length) return <InvestorFrame business={BUSINESS} me={me} current="home"><h1 className="lr-h1">Hello {me.name.split(/\s+/)[0]}</h1><p className="lr-lead">The {BUSINESS} documents and what each release added.</p><ReadingList base="/investor/read" /><WhatsNewFeed business={BUSINESS} feed={investorFeedItems().slice(0, 3)} compact /></InvestorFrame>;
  return <InvestorFrame business={BUSINESS} me={me} current="home"><InvestorDashboard business={BUSINESS} me={me} library={library} feed={investorFeedItems()} /><ReadingList base="/investor/read" /></InvestorFrame>;
}
