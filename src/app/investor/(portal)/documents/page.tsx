import { InvestorDocuments, InvestorFrame } from '@almash/kit/src/investor/ui.tsx';
import { ReadingList } from '@/features/investor/Library';
import { shownKinds } from '@almash/kit/src/investor/library.ts';
import { BUSINESS, readLibrary, requireInvestor } from '@/server/investor';

export const metadata = { title: 'Documents', robots: { index: false, follow: false } };
export default async function InvestorDocumentsPage() {
  const { me, cookie } = await requireInvestor();
  const library = await readLibrary(cookie), files = shownKinds(library).length > 0;
  // without an uploaded file the list on the site is the whole library: no "being prepared" note beside it
  return <InvestorFrame business={BUSINESS} me={me} current="documents">{files ? <InvestorDocuments library={library} /> : <h1 className="lr-h1">Documents</h1>}<ReadingList base="/investor/read" /></InvestorFrame>;
}
