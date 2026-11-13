import Link from 'next/link';
import { Head, Table } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

interface H { kind: string; title: string; note: string | null; url: string }
export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? '').trim().slice(0, 80);
  const hits = q.length >= 2 ? await read<H[]>('staff', 'search', { q }) : [];
  return (<>
    <Head title="Search" purpose="Find a lead, a cardholder, a concierge request, an invoice or a website chat by a name, an email, a number or an id." />
    <form action="/staff/search" method="get" role="search" className="row"><label className="sr" htmlFor="sq">Search for</label>
      <input className="input" id="sq" name="q" type="search" defaultValue={q} minLength={2} maxLength={80} required placeholder="email, name, invoice number" /><button className="btn btn--primary btn--sm" type="submit">Search</button></form>
    {q.length >= 2 && <Table rows={hits} rowKey={(h) => h.kind + h.url + h.title} empty="Nothing found." cols={[
      { label: 'Kind', cell: (h) => h.kind }, { label: 'What', cell: (h) => <Link href={h.url}>{h.title}</Link> }, { label: 'Note', cell: (h) => h.note ?? '' }]} />}
  </>);
}
