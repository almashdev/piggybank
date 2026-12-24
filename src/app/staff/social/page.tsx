import { SocialPage } from '@/features/social/ui';

// The staff mirror of Admin, Social: writers draft and edit, social approvers approve; paid requests stay with Admins.
export const metadata = { title: 'Social' };
export default async function Page({ searchParams }: { searchParams: Promise<{ view?: string; status?: string; id?: string; month?: string; week?: string }> }) {
  const sp = await searchParams;
  const view = ['queue', 'plan', 'new', 'channels', 'answers', 'report'].includes(sp.view ?? '') ? sp.view! : 'queue';
  return <SocialPage base="/staff/social" admin={false} view={view} status={sp.status ?? 'open'} id={/^[0-9a-f-]{36}$/.test(sp.id ?? '') ? sp.id : undefined} month={/^\d{4}-\d{2}-01$/.test(sp.month ?? '') ? sp.month : undefined} week={/^\d{4}-\d{2}-\d{2}$/.test(sp.week ?? '') ? sp.week : undefined} />;
}
