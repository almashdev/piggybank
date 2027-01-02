import { DataList } from '@/features/portal/DataList';
import { leads, leadTurn, type Lead } from '@/features/portal/lists';
import { one, type Params } from '@/features/portal/list-query';
import { Head, Tabs } from '@/features/portal/ui';
import { isAdmin, read, requireStaff } from '@/lib/server/session';
import { LeadDashboard } from '@almash/kit/lead-dashboard/view';
import { rangeOf, type LeadDashboardData } from '@almash/kit/lead-dashboard';
import '@almash/kit/lead-dashboard/lead-dashboard.css';

export default async function Page({ searchParams }: { searchParams: Promise<Params> }) {
  const q = await searchParams, me = await requireStaff('/staff/leads'), admin = isAdmin(me), status = one(q.status) === 'dashboard' && !admin ? 'open' : one(q.status) || 'open';
  const tabs = <Tabs base="/staff/leads" name="status" value={status} options={[['open', 'Open'], ['hot', 'Hot'], ['mine', 'Mine'], ['calls', 'Calls'], ['quiet', 'Gone quiet'], ['new', 'New'], ['won', 'Won'], ['lost', 'Lost'], ['all', 'All'], ...(admin ? [['dashboard', 'Dashboard'] as [string, string]] : [])]} />;
  if (status === 'dashboard') {
    const d = await read<LeadDashboardData>('staff', 'lead_dashboard', { range: rangeOf(one(q.range)) });
    return (<><Head title="Leads" purpose="Every way people reach us, and what became of them." topics={['leads']} />{tabs}<LeadDashboard d={d} base="/staff/leads?status=dashboard" currency="USD" words={{ request: 'Accounts', win: 'Cards' }} /></>);
  }
  const rows = (await read<Lead[]>('staff', 'leads', { status })).map((l) => ({ ...l, locked: leadTurn(l, me.staff_id, admin).locked }));
  // hot leads: the highest interest first (it cools with time), otherwise the newest first
  if (status === 'hot') rows.sort((a, b) => b.score - a.score || b.created_at.localeCompare(a.created_at));
  // calls about the licence: the next one first
  if (status === 'calls') rows.sort((a, b) => (a.call_at ?? '').localeCompare(b.call_at ?? ''));
  return (<>
    <Head title="Leads" purpose="Everyone who started the bot or left an email. Claim a lead to own it." more="Interest comes from what they did on the site and cools down with time. A new lead is on offer to one person first, then to all of Support, then to everyone. A claimed lead that nobody answers in time goes back to the team." topics={['leads']} />
    {tabs}
    <DataList def={leads} rows={rows} base="/staff/leads" sp={q} tab={['status']} exportable={admin} empty={status === 'quiet' ? 'Nobody has gone quiet. A lead shows here when we wrote last and heard nothing for some days, or left a form unsent a day ago.' : status === 'calls' ? 'No call is planned. A business books one on the licensing page once an Admin has entered the hours and the link in Settings, Licensing.' : status === 'hot' ? 'No hot leads right now. A lead turns hot when it clicks the bot, reads the fees and comes back within a few days.' : 'No leads here yet. They appear when someone starts the bot or sends a form.'}
      bulk={[...(status === 'quiet' ? [{ act: 'lead_follow_up', label: 'Follow up {n}', ask: 'Send one short message to {n} leads? Each lead gets it once, ever.' }] : []), { act: 'lead_claim', label: 'Claim {n}' }, { act: 'lead_set_status', label: 'Contacted', with: { status: 'contacted' } }, { act: 'lead_set_status', label: 'Lost', with: { status: 'lost' }, ask: 'Mark {n} leads as lost?' }, { act: 'lead_set_status', label: 'Spam', with: { status: 'spam' }, ask: 'Mark {n} leads as spam?' }]} />
  </>);
}
