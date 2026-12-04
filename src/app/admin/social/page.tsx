import { SocialPage } from '@/features/social/ui';

export const metadata = { title: 'Social' };
export default async function Page({ searchParams }: { searchParams: Promise<{ view?: string; status?: string; id?: string }> }) {
  const sp = await searchParams;
  return <SocialPage base="/admin/social" admin view={sp.view ?? 'queue'} status={sp.status ?? 'open'} id={/^[0-9a-f-]{36}$/.test(sp.id ?? '') ? sp.id : undefined} />;
}
