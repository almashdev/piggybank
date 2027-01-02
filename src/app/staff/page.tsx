import Link from 'next/link';
import { TodayHero } from '@almash/kit/ui/today';
import '@almash/kit/ui/today.css';
import { Live } from '@/components/client';
import { Badge, Do, waited, when } from '@/features/portal/ui';
import { dueToronto } from '@/lib/dates';
import { read, requireStaff } from '@/lib/server/session';
import { settled } from '@/lib/settle';

type D = Record<'live' | 'visitors_today' | 'bot_clicks_today' | 'leads_new' | 'leads_hot' | 'leads_unowned' | 'unanswered' | 'todos' | 'alerts_unseen' | 'owner_steps_open' | 'cases_late', number>;
interface W { kind: string; ref: string; who: string; line: string | null; since: string; due: string | null; late: boolean; hot: boolean; money: boolean; href: string; action: string }
const KIND: Record<string, string> = { telegram: 'Telegram', email: 'Email', chat: 'Website chat', support: 'Support', case: 'Case', dispute: 'Dispute', social: 'Social', lead: 'Lead', call: 'Call', deposit: 'Top-up', return: 'Send money back', approval: 'Approval', shipment: 'Physical card', todo: 'To-do' };
const SHOW: Array<[string, string, (w: W) => boolean]> = [['', 'All', () => true], ['late', 'Late', (w) => w.late], ['money', 'Money', (w) => w.money], ['messages', 'Messages', (w) => w.action === 'Reply'], ['leads', 'Leads', (w) => w.kind === 'lead' || w.kind === 'call']];
export default async function Page({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const show = (await searchParams).show ?? '', me = await requireStaff('/staff');
  // one failed read leaves a note, not a broken page (release 46 port: per-section fallbacks)
  const [w, r] = await Promise.all([settled(read<{ total: number; rows: W[] }>('staff', 'work'), 'work list'), settled(read<D>('staff', 'dashboard'), 'dashboard')]);
  const d = r.value, all = w.value?.rows ?? [], rows = all.filter((SHOW.find(([k]) => k === show) ?? SHOW[0]!)[2]);
  const now = new Date(), toronto = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', ...o }).format(now), hour = Number(toronto({ hour: 'numeric', hourCycle: 'h23' }));
  const total = w.value?.total ?? 0;
  const lead = !w.ok ? 'The work list did not load.' : total ? `${total === 1 ? '1 thing waits' : `${total} things wait`} for a person: late first, then money, hot leads and the longest wait.` : 'Nothing waits for a person right now.';
  return (<>
    <TodayHero link={Link} eyebrow={toronto({ weekday: 'long', month: 'long', day: 'numeric' })} title={`Good ${hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}, ${me.name.split(' ')[0]}`}
      lead={d ? lead : `${lead} The numbers did not load.`} actions={[{ label: 'Inbox', href: '/staff/inbox' }, { label: 'Leads', href: '/staff/leads' }, { label: 'Cardholders', href: '/staff/cardholders' }]}
      tiles={d ? [
        { label: 'People waiting for a reply', value: d.unanswered, href: '/staff/inbox', urgent: true }, { label: 'New leads without an owner', value: d.leads_unowned, href: '/staff/leads?status=new&owner=none', urgent: true },
        { label: 'To-dos open', value: d.todos, href: '/staff/todos' }, { label: 'Hot leads', value: d.leads_hot, href: '/staff/leads?status=hot' }, { label: 'New leads', value: d.leads_new, href: '/staff/leads?status=new' },
        { label: 'Alerts not seen', value: d.alerts_unseen, href: '/staff/alerts' }, { label: 'Visitors on the site now', value: d.live, href: '/staff/live-now' }, { label: 'Visitors today', value: d.visitors_today, href: '/staff/visitors' },
        { label: 'Bot button clicks today', value: d.bot_clicks_today, href: '/staff/visitors?days=1' }] : []} />
    <Live topics={['leads', 'inbox', 'chat', 'support', 'cases', 'todos']} />
    {w.ok ? null : <p className="alert" role="alert">The work list could not load just now. Reload the page in a moment; the rest of the portal works.</p>}
    {d && d.cases_late > 0 && <p className="alert"><Link className="alert__go" href="/staff/cases?status=late">{d.cases_late === 1 ? '1 case is late' : `${d.cases_late} cases are late`}</Link></p>}
    <nav className="tabs" aria-label="Filter">{SHOW.map(([k, l, f]) => <Link key={k} href={k ? `/staff?show=${k}` : '/staff'} aria-current={k === show ? 'page' : undefined}>{l} <span className="count">{all.filter(f).length}</span></Link>)}</nav>
    {w.ok && !rows.length && <p className="empty">{show ? 'Nothing here.' : 'Nothing is waiting. Every message is answered and every task is done.'}</p>}
    {rows.length > 0 && <ol className="work" data-guide="work-list">{rows.map((x) => <li key={x.kind + x.ref} data-row className={x.late ? 'is-late' : undefined}>
      <span className="work__kind">{KIND[x.kind] ?? x.kind}{x.late && <Badge status="late" />}{x.hot && <Badge status="hot" />}</span>
      <span className="work__who"><Link href={x.href}>{x.kind === 'todo' ? x.line : x.who}</Link></span>
      <span className="work__line" data-layout-ok>{x.kind === 'todo' ? '' : x.line}</span>
      <span className="work__when" title={when(x.since)}>{x.kind === 'call' ? when(x.due) : x.due ? (x.late ? `due ${dueToronto(x.due)}` : `due ${dueToronto(x.due)}, waiting ${waited(x.since)}`) : `waiting ${waited(x.since)}`}</span>
      <span className="work__do">{x.action === 'Claim' ? <Do name="lead_claim" path="/staff" set={{ id: x.ref }} submit="Claim" done="Yours." /> : x.action === 'Done' ? <><span data-done><Do name="todo_done" path="/staff" set={{ id: x.ref }} submit="Done" done="Done." /></span>{x.href !== '/staff/todos' && <Link className="btn btn--sm" href={x.href}>Open</Link>}</>
        : <Link className="btn btn--sm btn--primary" href={x.href}>{x.action}</Link>}</span></li>)}</ol>}
    {(w.value?.total ?? 0) > all.length && <p className="hint">Showing the first {all.length} of {w.value!.total}.</p>}
  </>);
}
