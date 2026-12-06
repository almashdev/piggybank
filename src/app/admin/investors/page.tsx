import '@almash/kit/src/learn/learn.css';
import '@almash/kit/src/investor/investor.css';
import { adminRead } from '@almash/kit/src/investor/index.ts';
import { AdminInvestors } from '@almash/kit/src/investor/ui.tsx';
import { investorDeps, requireInvestorAdmin } from '@/server/investor';
import { investorArchive, investorSaveDocument, investorSaveInvestor, investorSendLink } from '@/server/actions/investor';

// Admin > Investors (kit investor; reference platform release 50, 4300): the Documents library with its versions and the
// people let into the investor portal. Admins only: no staff role reads investor records.
export const metadata = { title: 'Investors', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';
export default async function AdminInvestorsPage({ searchParams }: { searchParams: Promise<{ ok?: string; m?: string }> }) {
  const staff = await requireInvestorAdmin();
  const sp = await searchParams;
  const notice = sp.m ? { ok: sp.ok === '1', message: sp.m.slice(0, 300) } : null;
  return <AdminInvestors data={await adminRead(investorDeps(), staff)} notice={notice} versionBase="/admin/investors/version"
    actions={{ saveInvestor: investorSaveInvestor, sendLink: investorSendLink, saveDocument: investorSaveDocument, archive: investorArchive }} />;
}
