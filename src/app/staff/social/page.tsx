import { SocialPage } from '@/features/social/ui';

// The staff mirror of Admin, Social: writers draft and edit, social approvers approve; paid requests stay with Admins.
export const metadata = { title: 'Social' };
export default async function Page({ searchParams }: { searchParams: Promise<{ view?: string; status?: string; id?: string }> }) {
  const sp = await searchParams;
  const view = ['queue', 'new', 'channels', 'inbox', 'report'].includes(sp.view ?? '') ? sp.view! : 'queue';
  return <SocialPage base="/staff/social" admin={false} view={view} status={sp.status ?? 'open'} id={/^[0-9a-f-]{36}$/.test(sp.id ?? '') ? sp.id : undefined} />;
}
