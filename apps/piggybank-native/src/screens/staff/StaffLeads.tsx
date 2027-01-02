import { stop } from '@almash/kit/time';
import { useState } from 'react';
import { door } from '../../session';
import { label, leadName, when } from '../../staff';
import { useNav } from '../../nav';
import { cameFrom, LEAD_SOURCES, waited } from '../../desk';
import { useAuth } from '../../auth';
import type { BulkChoice } from '../../ui/pick';
import { LeadDashboard } from './LeadDashboard';
import { StaffList, Tabs } from './kit';

export interface Lead {
  person_only?: boolean; id: string; created_at: string; last_in_at?: string; name: string | null; email: string | null; telegram_username: string | null; has_telegram: boolean; message: string | null; source: string; form: string | null; path: string | null; visitor: string | null; status: string; owner_id: string | null; owner: string | null; offered_to?: string | null; offered?: string | null; offered_until?: string | null; claim_ends_at?: string | null; score: number; level: string; is_test: boolean; why?: string | null; call_at?: string | null; last_signal_at?: string | null }

const TABS: Array<[string, string]> = [['open', 'Open'], ['hot', 'Hot'], ['mine', 'Mine'], ['calls', 'Calls'], ['quiet', 'Gone quiet'], ['new', 'New'], ['won', 'Won'], ['lost', 'Lost'], ['all', 'All']];
const DASH: [string, string] = ['dashboard', 'Dashboard'];
const FOLLOW: BulkChoice = { act: 'lead_follow_up', label: 'Follow up {n}', ask: 'Send one short message to {n} leads? Each lead gets it once, ever.' };
const PICK: BulkChoice[] = [{ act: 'lead_claim', label: 'Claim {n}' }, { act: 'lead_set_status', label: 'Contacted', with: { status: 'contacted' } }, { act: 'lead_set_status', label: 'Lost', with: { status: 'lost' }, ask: 'Mark {n} leads as lost?' }, { act: 'lead_set_status', label: 'Spam', with: { status: 'spam' }, ask: 'Mark {n} leads as spam?' }];
/** Why a lead is warm, and when it last did something. */
export const whyOf = (l: Lead) => (l.why ? `${l.why}${l.last_signal_at ? `, ${waited(l.last_signal_at)} ago` : ''}` : '');
/** Whose turn a new lead is: on offer to one person, or claimed and to be answered in time. `locked`: not this person's to claim now. */
export function leadTurn(l: Lead, me: string, admin: boolean): { line: string | null; locked: boolean } {
  if (l.offered_to && l.offered_until) return l.offered_to === me ? { line: `On offer to you until ${stop(when(l.offered_until))}`, locked: false } : { line: `On offer to ${l.offered} until ${stop(when(l.offered_until))} After that anybody can claim it.`, locked: !admin };
  if (l.owner_id && l.status === 'new' && l.claim_ends_at) return { line: `${l.owner_id === me ? 'Answer it or write a note' : `${l.owner} answers it`} before ${when(l.claim_ends_at)}, or it goes back to the team.`, locked: true };
  return { line: null, locked: false };
}
const newest = (a: Lead, b: Lead) => b.created_at.localeCompare(a.created_at), nextCall = (a: Lead, b: Lead) => (a.call_at ?? '').localeCompare(b.call_at ?? ''), hottest = (a: Lead, b: Lead) => b.score - a.score || newest(a, b);
export function StaffLeads({ status: first, owner: whose }: { status?: string; owner?: string }) {
  const [chosen, setStatus] = useState(first === 'dashboard' || TABS.some(([k]) => k === first) ? first! : 'open');
  const [level, setLevel] = useState('');
  const [src, setSrc] = useState('');
  const [owner, setOwner] = useState(whose === 'none' || whose === 'some' ? whose : '');
  const [order, setOrder] = useState('');
  const { push } = useNav();
  const { staff } = useAuth();
  const admin = staff?.role === 'admin' || staff?.role === 'super_admin';
  const status = chosen === 'dashboard' && !admin ? 'open' : chosen, hotFirst = !['new', 'won', 'lost'].includes(status) /* the order the database gives */, tabs = admin ? [...TABS, DASH] : TABS;
  if (status === 'dashboard') return <LeadDashboard tabs={<Tabs name="Leads" value={status} options={tabs} onChange={setStatus} />} />;
  return (
    <StaffList title="Leads" purpose="Everyone who started the bot or left an email. Claim a lead to own it. Interest comes from what they did on the site and cools down with time. A new lead is on offer to one person first, then to all of Support, then to everyone. A claimed lead that nobody answers in time goes back to the team." topics={['leads']} deps={[status]}
      load={() => door.read<Lead[]>('staff', 'leads', { status })} empty={status === 'quiet' ? 'Nobody has gone quiet. A lead shows here when we wrote last and heard nothing for some days, or left a form unsent a day ago.' : status === 'calls' ? 'No call is planned. A business books one on the licensing page once an Admin has entered the hours and the link in Settings, Licensing.' : status === 'hot' ? 'No hot leads right now. A lead turns hot when it clicks the bot, reads the fees and comes back within a few days.' : 'No leads here yet. They appear when someone starts the bot or sends a form.'}
      pick={{ title: 'Select leads', choices: status === 'quiet' ? [FOLLOW, ...PICK] : PICK }}
      filter={{ value: status, options: tabs, onChange: setStatus }}
      more={[{ title: 'Interest', value: level, options: [['', 'Any'], ['hot', 'Hot'], ['warm', 'Warm'], ['cold', 'Cold']], onChange: setLevel }, { title: 'From', value: src, options: [['', 'Anywhere'], ...Object.entries(LEAD_SOURCES)], onChange: setSrc },
        { title: 'Owner', value: owner, options: [['', 'Anyone'], ['none', 'No owner'], ['some', 'Has an owner']], onChange: setOwner }, { title: 'Order', value: order, options: [['', status === 'calls' ? 'Next call first' : hotFirst ? 'Highest interest' : 'Newest first'], hotFirst && status !== 'calls' ? ['new', 'Newest first'] : ['hot', 'Highest interest']], onChange: setOrder }]}
      rows={(rows) => rows.filter((l) => (!level || l.level === level) && (!src || l.source === src) && (!owner || (owner === 'none') === !l.owner_id)).sort(order ? (order === 'hot' ? hottest : newest) : status === 'calls' ? nextCall : () => 0).map((l) => ({ id: l.id, title: leadName(l),
        detail: [l.call_at ? `Call ${when(l.call_at)}` : '', whyOf(l), `${label(l.level)} ${l.score} · ${label(l.status)} · ${cameFrom(l)}${l.is_test ? ', test' : ''} · ${l.owner ?? 'no owner'}`, leadTurn(l, staff?.staff_id ?? '', admin).line ?? ''].filter(Boolean).join('\n'), trailing: when(l.created_at), onPress: () => push('StaffLeadsItem', { id: l.id }) }))} />
  );
}
