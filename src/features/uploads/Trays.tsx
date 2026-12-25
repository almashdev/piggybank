'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { UploadTray } from '@almash/kit/uploads/tray';
import '@almash/kit/uploads/uploads.css';
import { staffUploads, uploads } from './queue';

/** What is still on its way, on every page of the account or the team portal. `user` is the person's id, null when nobody may send. */
export function FileTray({ as, user }: { as: 'account' | 'staff'; user: string | null }) {
  const router = useRouter();
  return <UploadTray box={as === 'staff' ? staffUploads : uploads} user={user} onSaved={() => router.refresh()} link={(href, text, c) => <Link href={href} className={c}>{text}</Link>} />;
}
