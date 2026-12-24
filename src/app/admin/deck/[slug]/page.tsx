import '@almash/kit/src/learn/learn.css';
import '@/features/investor/investor.css';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { LIBRARY } from '@/content/investor-library';
import { DocView } from '@/features/investor/Library';
import { requireAdmin } from '@/lib/server/session';

// The same documents the investors read, for an Admin to check.
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  await requireAdmin('/admin/deck');
  const { slug } = await params, d = LIBRARY.find((x) => x.slug === slug);
  if (!d) notFound();
  return <><p><Link href="/admin/deck">Back to the deck</Link></p><DocView d={d} sources /></>;
}
