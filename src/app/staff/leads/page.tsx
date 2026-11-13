import Link from 'next/link';
import { Badge, Do, Head, Table, Tabs, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

export interface Lead { id: string; created_at: string; name: string | null; email: string | null; telegram_username: string | null; has_telegram: boolean; message: string | null; source: string; form: string | null; path: string | null; visitor: string | null; status: string; owner_id: string | null; owner: string | null; score: number; level: string; is_test: boolean }
export const who = (l: Lead) => l.name || l.email || (l.telegram_username ? `@${l.telegram_username}` : 'Telegram lead');

export default async function Page({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const status = (await searchParams).status ?? 'open';
  const rows = await read<Lead[]>('staff', 'leads', { status });
  return (<>
    <Head title="Leads" purpose="Everyone who started the bot or left an email, newest first. Claim a lead to own it." topics={['leads']} />
    <Tabs base="/staff/leads" name="status" value={status} options={[['open', 'Open'], ['mine', 'Mine'], ['new', 'New'], ['won', 'Won'], ['lost', 'Lost'], ['all', 'All']]} />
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
