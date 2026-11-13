import Link from 'next/link';
import { Head, Tiles } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

interface H { jobs: Array<{ job: string; ok: boolean }>; owner_steps: Array<{ done_at: string | null; needed_for: string }>; schema: number; audit_chain_ok: boolean }
interface S { indexable: number; indexnow_waiting: number; facts: unknown[] }
export default async function Page() {
  const [h, seo, d] = await Promise.all([read<H>('admin', 'health'), read<S>('admin', 'seo'), read<Record<string, number>>('staff', 'dashboard')]);
  const failing = h.jobs.filter((j) => !j.ok).length, open = h.owner_steps.filter((s) => !s.done_at && s.needed_for === 'R1').length;
  return (<>
    <Head title="Admin overview" purpose="The state of the site in one look. Everything staff see is one click away in the menu." topics={['leads', 'inbox', 'alerts', 'seo']} />
    <Tiles items={[
      { k: 'Background jobs failing', v: failing, href: '/admin/health', warn: failing > 0 }, { k: 'Owner steps still open', v: open, href: '/admin/health', warn: open > 0 },
      { k: 'Search pages in the sitemap', v: seo.indexable, href: '/admin/seo' }, { k: 'Facts entered', v: seo.facts.length, href: '/admin/seo', warn: seo.facts.length === 0 },
      { k: 'Chats waiting', v: d.unanswered ?? 0, href: '/staff/inbox' }, { k: 'Leads without an owner', v: d.leads_unowned ?? 0, href: '/staff/leads' },
      { k: 'Audit log chain', v: h.audit_chain_ok ? 'Intact' : 'Broken', href: '/admin/audit', warn: !h.audit_chain_ok }, { k: 'Database schema', v: h.schema }
    ]} />
    {seo.facts.length === 0 && <p className="alert">No fees, limits or accepted coins are entered yet, so the fees page says the schedule is being confirmed and no coin page is public. <Link href="/admin/seo">Enter the issuer-approved facts</Link>.</p>}
  </>);
}
