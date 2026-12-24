import Link from 'next/link';
import { Head, Tiles, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';
import { settle } from '@/lib/settle';

interface H { jobs: Array<{ job: string; ok: boolean }>; owner_steps: Array<{ done_at: string | null; needed_for: string }>; schema: number; audit_chain_ok: boolean }
interface S { indexable: number; indexnow_waiting: number; facts: unknown[] }
interface Light { key: string; name: string; level: 'green' | 'amber' | 'red'; detail: string; at: string | null; href: string }
const WORD = { green: 'Good', amber: 'Look', red: 'Fix' };
export default async function Page() {
  const [h, seo, d, lights] = await Promise.all([read<H>('admin', 'health'), read<S>('admin', 'seo'), settle(read<Record<string, number>>('staff', 'dashboard'), {} as Record<string, number>, 'dashboard'), settle(read<Light[]>('admin', 'health_strip'), [], 'health strip')]);
  const open = h.owner_steps.filter((s) => !s.done_at && s.needed_for === 'R1').length, bad = lights.filter((l) => l.level === 'red').length;
  return (<>
    <Head title="Admin overview" purpose="The state of the business in one look. The daily work list is on Today." topics={['leads', 'inbox', 'alerts', 'seo']} />
    <section aria-label="Health"><h2 className="h-sm">{bad ? `${bad} ${bad === 1 ? 'part needs' : 'parts need'} fixing` : lights.length ? 'Everything runs' : 'Health could not load'}</h2>
      <ul className="lights" data-guide="health-strip">{lights.map((l) => <li key={l.key}><Link href={l.href} className={`light light--${l.level}`}><span className="light__top"><strong>{l.name}</strong><span className="light__word">{WORD[l.level]}</span></span><span>{l.detail}</span><small className="hint">{l.at ? `Last: ${when(l.at)}` : 'Nothing on record yet'}</small></Link></li>)}</ul></section>
    <Tiles items={[
      { k: 'People waiting for a reply', v: d.unanswered ?? 0, href: '/staff/inbox', warn: (d.unanswered ?? 0) > 0 }, { k: 'Leads without an owner', v: d.leads_unowned ?? 0, href: '/staff/leads?status=new&owner=none' },
      { k: 'Owner steps still open', v: open, href: '/admin/health#steps', warn: open > 0 }, { k: 'Search pages in the sitemap', v: seo.indexable, href: '/admin/seo' }, { k: 'Facts entered', v: seo.facts.length, href: '/admin/seo', warn: seo.facts.length === 0 },
      { k: 'Audit log chain', v: h.audit_chain_ok ? 'Intact' : 'Broken', href: '/admin/audit', warn: !h.audit_chain_ok }]} />
    {seo.facts.length === 0 && <p className="alert">No fees, limits or accepted coins are entered yet, so the fees page says the schedule is being confirmed and no coin page is public. <Link href="/admin/seo">Enter the issuer-approved facts</Link>.</p>}
  </>);
}
