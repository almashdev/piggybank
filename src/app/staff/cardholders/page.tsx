import Link from 'next/link';
import { Badge, Head, Table, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

interface C { id: string; email: string | null; telegram_username?: string | null; status: string; created_at: string; last_sign_in_at: string | null; deletion_requested_at: string | null; erased_at?: string | null; is_test: boolean; waiting: number }
export default async function Page() {
  const rows = await read<C[]>('staff', 'cardholders');
  return (<>
    <Head title="Cardholders" purpose="People with a cardholder account, their support messages and their requests. Card numbers are never here: they stay at the issuer." topics={['support']} />
    <Table rows={rows} rowKey={(c) => c.id} empty="No cardholder has signed in yet." cols={[
      { label: 'Email', cell: (c) => <Link href={`/staff/cardholders/${c.id}`}>{c.email ?? (c.telegram_username ? `@${c.telegram_username}` : c.erased_at ? 'Deleted account' : 'Telegram cardholder')}</Link> }, { label: 'Waiting', cell: (c) => (c.waiting > 0 ? <Badge s="urgent" /> : '') },
      { label: 'Status', cell: (c) => <><Badge s={c.status} />{c.erased_at ? ' deleted' : c.deletion_requested_at ? ' deletion requested' : ''}{c.is_test ? ' test' : ''}</> },
      { label: 'Last sign-in', cell: (c) => when(c.last_sign_in_at) }, { label: 'Created', cell: (c) => when(c.created_at) }]} />
  </>);
}
