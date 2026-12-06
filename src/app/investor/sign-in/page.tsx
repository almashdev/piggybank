import '@almash/kit/src/learn/learn.css';
import '@almash/kit/src/investor/investor.css';
import { redirect } from 'next/navigation';
import { InvestorSignIn } from '@almash/kit/src/investor/ui.tsx';
import { BUSINESS, currentInvestor } from '@/server/investor';

export const metadata = { title: `Investor sign-in`, robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';
export default async function InvestorSignInPage({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string; out?: string }> }) {
  if (await currentInvestor()) redirect('/investor');
  const sp = await searchParams;
  return <InvestorSignIn business={BUSINESS} sent={sp.sent === '1'} out={sp.out === '1'} error={sp.error ?? null} />;
}
