import { redirect } from 'next/navigation';
import { GrowthDesk } from '@/features/growth/ui';
import { mayGrow } from '@/features/growth/role';
import { requireStaff } from '@/lib/server/session';

// The growth desk (REQ-081): for the growth role and Admins. The database refuses anybody else, so they go to their own first page.
export const metadata = { title: 'Growth desk' };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  if (!mayGrow(await requireStaff('/staff/growth'))) redirect('/staff');
  return <GrowthDesk sp={await searchParams} />;
}
