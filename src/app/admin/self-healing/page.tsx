import '@almash/kit/src/learn/learn.css';
import type { HealStatus } from '@almash/kit/src/heal/index.ts';
import { SelfHealing } from '@almash/kit/src/heal/ui.tsx';
import { Table, when } from '@/features/portal/ui';
import { read, requireAdmin } from '@/lib/server/session';
import { healResolve, healSaveFix, healToggle } from '@/server/actions/heal';

// Admin > Self-healing (migration 0042): what the site fixed by itself, what it could not, the fix library, and the real errors
// of the last days. Admins only: no staff role sees site health.
export const metadata = { title: 'Self-healing', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';
interface SiteError { signature: string; kind: string; message: string; count: number; pages: string[]; last_at: string }
export default async function SelfHealingPage({ searchParams }: { searchParams: Promise<{ ok?: string; m?: string }> }) {
  await requireAdmin('/admin/self-healing');
  const sp = await searchParams;
  const [status, errors] = await Promise.all([read<HealStatus>('admin', 'self_healing'), read<SiteError[]>('admin', 'site_errors')]);
  return (<>
    <SelfHealing status={status} resolve={healResolve} saveFix={healSaveFix} toggle={healToggle} notice={sp.m ? { ok: sp.ok === '1', message: sp.m.slice(0, 300) } : null} />
    <section className="panel"><h2>Site errors, last 3 days</h2>
      <p className="hint">Real errors of the code of this site, with no names, addresses or numbers. Each kind has one quiet To do.</p>
      <Table rows={errors} rowKey={(e) => e.signature} empty="No errors in the last 3 days." cols={[
        { label: 'Last seen', cell: (e) => when(e.last_at) }, { label: 'Kind', cell: (e) => e.kind }, { label: 'Times', cell: (e) => e.count },
        { label: 'Message', cell: (e) => e.message }, { label: 'Pages', cell: (e) => e.pages.join(', ') }]} />
    </section>
  </>);
}
