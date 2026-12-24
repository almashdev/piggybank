import { GrowthDesk } from '@/features/growth/ui';

// The growth desk (REQ-081): for the growth role and Admins. The database refuses anybody else.
export const metadata = { title: 'Growth desk' };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) { return <GrowthDesk sp={await searchParams} />; }
