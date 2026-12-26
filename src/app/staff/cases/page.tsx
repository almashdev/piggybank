import { Head, Tabs } from '@/features/portal/ui';
import { CaseCard, type Case } from '@/features/portal/CaseCard';
import type { SavedReply } from '@/features/portal/Composer';
import { getSession, isAdmin, read } from '@/lib/server/session';
import { settle } from '@/lib/settle';

export const metadata = { title: 'Cases' };
export default async function Page({ searchParams }: { searchParams: Promise<{ status?: string; id?: string }> }) {
  const sp = await searchParams, bad = !!sp.id && !/^[0-9a-f-]{36}$/.test(sp.id), status = sp.id ? '' : sp.status ?? 'active';
  const [rows, me, replies] = await Promise.all([bad ? [] : read<Case[]>('staff', 'card_cases', { status, id: sp.id ?? '' }), getSession(), settle(read<SavedReply[]>('staff', 'saved_replies'), [], 'saved replies')]);
  return (<>
    <Head title="Cases" purpose="Account actions and support cases, late ones first. The person sees the case card at once." more="The first reply of a person goes out within the promised hours. A decision comes within 5 business days, or a written update." topics={['cases']} />
    <Tabs base="/staff/cases" name="status" value={sp.id ? '-' : status} options={[['active', 'Open'], ['late', 'Late'], ['decided', 'Decided'], ['closed', 'Closed'], ['', 'All']]} />
    {!rows.length && <p className="empty">{sp.id ? 'There is no case at this address. Choose Open to see every open case.' : 'No cases here. When a case opens it shows up at once, late ones first.'}</p>}
    {rows.map((k, i) => <CaseCard key={k.id} k={k} admin={!!me && isAdmin(me)} path="/staff/cases" replies={replies} next={rows[i + 1] ? `/staff/cases?id=${rows[i + 1]!.id}` : undefined} />)}
  </>);
}
