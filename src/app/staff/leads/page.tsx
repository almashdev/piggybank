import Link from 'next/link';
import { Badge, Do, Head, Table, Tabs, when } from '@/features/portal/ui';
import { isAdmin, read, requireStaff } from '@/lib/server/session';
import { LeadDashboard } from '@almash/kit/lead-dashboard/view';
import { rangeOf, type LeadDashboardData } from '@almash/kit/lead-dashboard';
import '@almash/kit/lead-dashboard/lead-dashboard.css';

export interface Lead { id: string; created_at: string; name: string | null; email: string | null; telegram_username: string | null; has_telegram: boolean; message: string | null; source: string; form: string | null; path: string | null; visitor: string | null; status: string; owner_id: string | null; owner: string | null; score: number; level: string; is_test: boolean }
export const who = (l: Lead) => l.name || l.email || (l.telegram_username ? `@${l.telegram_username}` : 'Telegram lead');

export default async function Page({ searchParams }: { searchParams: Promise<{ status?: string; range?: string }> }) {
  const q = await searchParams, admin = isAdmin(await requireStaff('/staff/leads')), status = q.status === 'dashboard' && !admin ? 'open' : q.status ?? 'open';
  const tabs = <Tabs base="/staff/leads" name="status" value={status} options={[['open', 'Open'], ['mine', 'Mine'], ['new', 'New'], ['won', 'Won'], ['lost', 'Lost'], ['all', 'All'], ...(admin ? [['dashboard', 'Dashboard'] as [string, string]] : [])]} />;
  if (status === 'dashboard') {
    const d = await read<LeadDashboardData>('staff', 'lead_dashboard', { range: rangeOf(q.range) });
    return (<><Head title="Leads" purpose="Every way people reach us, and what became of them." topics={['leads']} />{tabs}<LeadDashboard d={d} base="/staff/leads?status=dashboard" currency="USD" words={{ request: 'Accounts', win: 'Cards' }} /></>);
  }
  const rows = await read<Lead[]>('staff', 'leads', { status });
  return (<>
    <Head title="Leads" purpose="Everyone who started the bot or left an email, newest first. Claim a lead to own it." topics={['leads']} />
    {tabs}
    <Table rows={rows} rowKey={(l) => l.id} empty="No leads here yet. They appear when someone starts the bot or sends a form." cols={[
      { label: 'Lead', cell: (l) => <Link href={`/staff/leads/${l.id}`}>{who(l)}</Link> },
      { label: 'Intent', cell: (l) => <><Badge s={l.level} /> {l.score}</> },
      { label: 'Status', cell: (l) => <Badge s={l.status} /> },
      { label: 'From', cell: (l) => `${l.source}${l.form ? ` (${l.form})` : ''}${l.is_test ? ', test' : ''}` },
      { label: 'Owner', cell: (l) => l.owner ?? <Do name="lead_claim" path="/staff/leads" set={{ id: l.id }} submit="Claim" done="Yours." /> },
      { label: 'Created', cell: (l) => when(l.created_at) }
    ]} />
  </>);
}
