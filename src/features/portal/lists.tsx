import { stop } from '@almash/kit/time';
import Link from 'next/link';
import { longDate } from '@/lib/dates';
import { label, usd } from '@/features/card/format';
import type { Ship } from '@/features/card/types';
import { one, type Params } from './list-query';
import { countryName } from '@/features/growth/country';
import type { DataListDef } from './DataList';
import { Badge, Do, waited, when } from './ui';

// Every list of the portals in one place: its columns, filters and sort order, and how it is read. The page and the CSV
// route (/staff/export/<list>) use the same definition, so the file holds exactly what the screen shows.
export interface Lead { /** on offer to a colleague now (set by the page) */ locked?: boolean; id: string; person_only: boolean; created_at: string; last_in_at?: string; name: string | null; email: string | null; telegram_username: string | null; has_telegram: boolean; message: string | null; source: string; form: string | null; path: string | null; visitor: string | null; status: string; owner_id: string | null; owner: string | null; offered_to?: string | null; offered?: string | null; offered_until?: string | null; claim_ends_at?: string | null; score: number; level: string; is_test: boolean; why: string | null; last_signal_at: string | null; /** the next call about the licence */ call_at?: string | null }
export const who = (l: Lead) => l.name || l.email || (l.telegram_username ? `@${l.telegram_username}` : 'Telegram lead');
const opts = (xs: string[]): Array<[string, string]> => xs.map((x) => [x, label(x)]);

/** Whose turn a new lead is: on offer to one person, or claimed and to be answered in time. `locked`: not this person's to claim now. */
export function leadTurn(l: Lead, me: string, admin: boolean): { line: string | null; locked: boolean } {
  if (l.offered_to && l.offered_until) return l.offered_to === me ? { line: `On offer to you until ${stop(when(l.offered_until))}`, locked: false } : { line: `On offer to ${l.offered} until ${stop(when(l.offered_until))} After that anybody can claim it.`, locked: !admin };
  if (l.owner_id && l.status === 'new' && l.claim_ends_at) return { line: `${l.owner_id === me ? 'Answer it or write a note' : `${l.owner} answers it`} before ${when(l.claim_ends_at)}, or it goes back to the team.`, locked: true };
  return { line: null, locked: false };
}

export const leads: DataListDef<Lead> = {
  list: 'leads', cap: 2000, rowKey: (l) => l.id,
  cols: [
    { label: 'Lead', text: who, sort: 'name', cell: (l) => <><Link href={`/staff/leads/${l.id}`}>{who(l)}</Link>{l.call_at && <span className="why">Call {when(l.call_at)}</span>}</> },
    { label: 'Interest', text: (l) => l.score, sort: 'interest', cell: (l) => <><Badge status={l.level} /> {l.score}{l.why && <span className="why">{l.why}{l.last_signal_at ? `, ${waited(l.last_signal_at)} ago` : ''}</span>}</> },
    { label: 'Status', text: (l) => l.status, sort: 'status', cell: (l) => <Badge status={l.status} /> },
    { label: 'From', text: (l) => `${l.source}${l.form ? ` (${l.form})` : ''}${l.is_test ? ', test' : ''}` },
    { label: 'Owner', text: (l) => l.owner, sort: 'owner', cell: (l) => l.owner ?? (l.locked ? <span className="hint">On offer to {l.offered}</span> : <Do name="lead_claim" path="/staff/leads" set={{ id: l.id }} submit="Claim" done="Yours." guide="lead-claim" />) },
    { label: 'Created', text: (l) => l.created_at, sort: 'created', cell: (l) => when(l.created_at) }],
  filters: [{ name: 'level', label: 'Interest', options: opts(['hot', 'warm', 'cold']), test: (l, v) => l.level === v }, { name: 'from', label: 'From', options: opts(['form', 'telegram', 'email', 'game', 'staff']), test: (l, v) => l.source === v },
    { name: 'owner', label: 'Owner', options: [['none', 'No owner'], ['some', 'Has an owner']], test: (l, v) => (v === 'none') === !l.owner_id }]
};
export interface Holder { id: string; email: string | null; telegram: string | null; tier: string; balance_cents: number; restricted: boolean; status: string; created_at: string; last_sign_in_at: string | null; deletion_requested_at: string | null; erased_at?: string | null; is_test: boolean; waiting: number }
export const holderName = (c: Pick<Holder, 'email' | 'telegram' | 'erased_at'> & { merged_into?: string | null }) => c.email ?? (c.telegram ? `@${c.telegram}` : c.erased_at ? 'Deleted account' : c.merged_into ? 'Joined account' : 'Telegram cardholder');
const leaving = (c: Holder) => !!c.deletion_requested_at && !c.erased_at;
export const cardholders: DataListDef<Holder> = {
  list: 'cardholders', cap: 2000, rowKey: (c) => c.id,
  cols: [
    { label: 'Cardholder', text: holderName, sort: 'name', cell: (c) => <Link href={`/staff/cardholders/${c.id}`}>{holderName(c)}</Link> },
    { label: 'Needs us', text: (c) => [c.waiting > 0 ? 'message waiting' : '', c.restricted ? 'account restricted' : '', leaving(c) ? 'deletion requested' : ''].filter(Boolean).join(', '), cell: (c) => <>{c.waiting > 0 && <Badge status="urgent" />} {c.restricted && <Badge status="restricted" />} {leaving(c) && <Badge status="deletion_requested" />}</> },
    { label: 'Tier', text: (c) => label(c.tier), sort: 'tier' }, { label: 'Balance', text: (c) => c.balance_cents / 100, sort: 'balance', cell: (c) => usd(c.balance_cents) },
    { label: 'Status', text: (c) => `${c.erased_at ? 'deleted' : c.status}${c.is_test ? ' (test)' : ''}`, sort: 'status', cell: (c) => <><Badge status={c.erased_at ? 'deleted' : c.status} />{c.is_test ? ' test' : ''}</> },
    { label: 'Last sign-in', text: (c) => c.last_sign_in_at, sort: 'seen', cell: (c) => when(c.last_sign_in_at) }, { label: 'Joined', text: (c) => c.created_at, sort: 'joined', cell: (c) => when(c.created_at) }],
  filters: [{ name: 'tier', label: 'Tier', options: opts(['piglet', 'truffle', 'vault']), test: (c, v) => c.tier === v }, { name: 'state', label: 'Status', options: opts(['active', 'closed']), test: (c, v) => c.status === v },
    { name: 'needs', label: 'Needs us', options: [['message', 'Message waiting'], ['restricted', 'Account restricted'], ['deletion', 'Deletion requested']], test: (c, v) => (v === 'message' ? c.waiting > 0 : v === 'restricted' ? c.restricted : leaving(c)) }]
};
export interface Todo { id: string; title: string; url: string | null; source: string; due: string | null; created_at: string; done_at: string | null; /** why it cannot be ticked off by hand yet */ held: string | null }
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });
export const isLate = (t: Pick<Todo, 'due' | 'done_at'>) => !!t.due && !t.done_at && t.due < today();
export const todos: DataListDef<Todo> = {
  list: 'todos', cap: 2000, rowKey: (t) => t.id,
  cols: [
    { label: 'What', text: (t) => t.title, sort: 'what', cell: (t) => (t.url ? <Link href={t.url}>{t.title}</Link> : t.title) }, { label: 'From', text: (t) => label(t.source), sort: 'from' },
    { label: 'Due', text: (t) => t.due, sort: 'due', cell: (t) => (t.due ? <>{longDate(t.due)} {isLate(t) && <Badge status="late" />}</> : '') }, { label: 'Added', text: (t) => t.created_at, sort: 'added', cell: (t) => when(t.created_at) },
    { label: 'Action', text: (t) => t.done_at, cell: (t) => (t.done_at ? when(t.done_at) : <span className="acts">{t.held ? <span className="hint">{t.held}</span> : <span data-done><Do name="todo_done" path="/staff/todos" set={{ id: t.id }} submit="Done" done="Done." /></span>}<Do name="todo_snooze" path="/staff/todos" set={{ id: t.id }} submit="Tomorrow" done="Back tomorrow." /></span>) }],
  filters: [{ name: 'when', label: 'Due', options: [['late', 'Late'], ['today', 'Today'], ['later', 'Later'], ['none', 'No date']], test: (t, v) => (v === 'late' ? isLate(t) : v === 'today' ? t.due === today() : v === 'later' ? !!t.due && t.due > today() : !t.due) }]
};
/** Late first, then by the day they are due, then the newest. */
export const todoOrder = (a: Todo, b: Todo) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || b.created_at.localeCompare(a.created_at);
export const shipments: DataListDef<Ship> = {
  list: 'shipments', cap: 2000, rowKey: (r) => r.id,
  cols: [
    { label: 'Ordered', text: (r) => r.at, sort: 'ordered', cell: (r) => when(r.at) }, { label: 'Card', text: (r) => `${label(r.tier)}${r.vault_number ? ` No. ${String(r.vault_number).padStart(3, '0')}` : ''}`, sort: 'card' },
    { label: 'To', text: (r) => r.country, sort: 'to' }, { label: 'Status', text: (r) => r.status, sort: 'status', cell: (r) => <Badge status={r.status} /> }, { label: 'Tracking', text: (r) => r.tracking },
    { label: 'Person', cell: (r) => <Link href={`/staff/cardholders/${r.holder}?tab=cards`}>Open the cardholder</Link> }],
  filters: [{ name: 'state', label: 'Status', options: opts(['ordered', 'engraving', 'shipped', 'delivered', 'cancelled']), test: (r, v) => r.status === v }]
};
export interface Visit { id: string; country: string | null; last_seen_at: string; last_path: string | null; first_path: string | null; referrer: string | null; device: string | null; views: number; live: boolean; lead_id: string | null; bot_clicks: number }
export const visitors: DataListDef<Visit> = {
  list: 'visitors', rowKey: (r) => r.id,
  cols: [
    { label: 'Visitor', text: (r) => r.id.slice(0, 8), cell: (r) => <>{r.live && <Badge status="active" />} <span className="mono whole">{r.id.slice(0, 8)}</span></> }, { label: 'Country', text: (r) => (r.country ? countryName(r.country) : ''), sort: 'country' }, { label: 'Last page', text: (r) => r.last_path, sort: 'page' }, { label: 'Landed on', text: (r) => r.first_path, sort: 'landed' },
    { label: 'Came from', text: (r) => r.referrer || 'Direct', sort: 'came' }, { label: 'Device', text: (r) => r.device }, { label: 'Views', text: (r) => r.views, sort: 'views' }, { label: 'Bot clicks', text: (r) => r.bot_clicks, sort: 'clicks' },
    { label: 'Lead', cell: (r) => (r.lead_id ? <Link href={`/staff/leads/${r.lead_id}`}>See lead</Link> : '') }, { label: 'Last seen', text: (r) => r.last_seen_at, sort: 'seen', cell: (r) => when(r.last_seen_at) }],
  filters: [{ name: 'now', label: 'On the site', options: [['yes', 'Right now']], test: (r) => r.live }, { name: 'lead', label: 'Lead', options: [['yes', 'Became a lead'], ['no', 'Not yet']], test: (r, v) => (v === 'yes') === !!r.lead_id }]
};

/** How the CSV route reads a list: the same door read and tab as its page. */
export const EXPORTS = {
  leads: { def: leads, name: 'leads', p: (sp: Params) => ({ status: one(sp.status) || 'open' }) }, cardholders: { def: cardholders, name: 'cardholders', p: () => ({}) },
  todos: { def: todos, name: 'todos', p: (sp: Params) => ({ show: one(sp.show) || 'open' }) }, shipments: { def: shipments, name: 'card_shipments', p: () => ({}) }
} as const;
