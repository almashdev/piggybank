import '@almash/kit/sign-docs/sign-docs.css';
import '@/styles/sign-docs.css';
import Link from 'next/link';
import type { DocRow } from '@almash/kit/src/sign-docs/model.ts';
import { SignDocsList } from '@almash/kit/sign-docs/SignDocsList';
import { SignDocUpload } from '@almash/kit/sign-docs/Staff';
import { signWords, whoSees } from '@/features/documents/words';
import { Head } from '@/features/portal/ui';
import { isAdmin, read, requireStaff } from '@/lib/server/session';

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const s = await requireStaff('/staff/documents'), q = ((await searchParams).q ?? '').slice(0, 60), rows = await read<DocRow[]>('staff', 'sign_docs', { q }), words = signWords(s.role);
  return (<>
    <Head title="PDFs to sign" purpose="Upload a PDF, check the places to fill in, and send it to the people who sign." more={`Everyone gets the signed PDF with its certificate. ${whoSees(s.role)}`} topics={['sign_docs']}>
      {isAdmin(s) && <p className="hint">To write the text here and fill in its fields, open <Link href="/admin/documents">Documents to sign</Link>.</p>}</Head>
    <section className="panel"><h2>New PDF</h2><SignDocUpload words={words} /></section>
    <h2 className="h-sm">Documents</h2>
    {(rows.length > 7 || q) && <form className="inline" role="search"><input className="input" type="search" name="q" defaultValue={q} placeholder="Title, number, name or email" aria-label="Search documents" maxLength={60} /><button className="btn btn--sm">Search</button></form>}
    {q && !rows.length ? <p className="empty">Nothing found for this search.</p> : <SignDocsList rows={rows} words={words} />}
  </>);
}
