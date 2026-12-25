import '@almash/kit/src/learn/learn.css';
import { GuideBook } from '@almash/kit/src/learn/ui.tsx';
import { requireStaff } from '@/lib/server/session';
import { guidesFor, LEARN } from '@/features/learn/server';

export const metadata = { title: 'Guide' };
export default async function GuidePage({ searchParams }: { searchParams: Promise<{ portal?: string }> }) {
  const staff = await requireStaff(LEARN.guide);
  const { portal } = await searchParams;
  return <GuideBook guides={await guidesFor(staff.sid, staff.role)} portal={portal} base={LEARN.guide} />;
}
