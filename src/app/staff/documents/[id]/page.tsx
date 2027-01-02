import '@almash/kit/sign-docs/sign-docs.css';
import '@/styles/sign-docs.css';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { DocView } from '@almash/kit/src/sign-docs/model.ts';
import { SignDoc } from '@almash/kit/sign-docs/Staff';
import { signWords } from '@/features/documents/words';
import { Head } from '@/features/portal/ui';
import { read, requireStaff } from '@/lib/server/session';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, s = await requireStaff(`/staff/documents/${id}`);
  // a document of another desk answers like one that is not there
  const doc = await read<DocView>('staff', 'sign_doc', { id }).catch((e: { code?: string }) => { if (e.code === 'P0001') return null; throw e; });
  if (!doc) notFound();
  return (<>
    <p className="hint"><Link href="/staff/documents">PDFs to sign</Link>, {doc.number}</p>
    <Head title={doc.title} purpose={doc.state === 'draft' ? 'Check every place, then send it.' : 'Who signed, and what comes next.'} topics={['sign_docs']} />
    <SignDoc doc={doc} words={signWords(s.role)} />
  </>);
}
