import Link from 'next/link';
import { Head, Table, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

interface U { kind: 'chat' | 'support' | 'lead'; ref: string; href: string; label: string; since: string; waiting_min: number }
const KIND: Record<U['kind'], string> = { chat: 'Website chat', support: 'Cardholder message', lead: 'New lead' };
export default async function Page() {
  const rows = await read<U[]>('staff', 'unanswered');
  return (<>
    <Head title="Unanswered" purpose="Every chat, cardholder message and new lead that waits for a person, the longest wait first. Open one, answer it, and it leaves this list." topics={['todos']} />
    <Table rows={rows} rowKey={(r) => r.kind + r.ref} empty="Nothing is waiting. Nice." cols={[
      { label: 'What', cell: (r) => <Link href={r.href}>{KIND[r.kind]}</Link> }, { label: 'About', cell: (r) => r.label },
      { label: 'Waiting', cell: (r) => (r.waiting_min >= 60 ? `${Math.floor(r.waiting_min / 60)} h ${r.waiting_min % 60} min` : `${r.waiting_min} min`) },
      { label: 'Since', cell: (r) => when(r.since) }
    ]} />
  </>);
}
