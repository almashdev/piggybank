import { useState } from 'react';
import { Button, Field, Note, P, Row } from '../../ui/ui';
import { adminApi } from '../../admin-api';
import { APPROVAL, declineWord, label, partOf, usd, when, type FieldDef } from '../../admin-form';
import type { Answer } from '@almash/kit/native-app/api-core';
import { useNav } from '../../nav';
import { useGo } from '../staff/kit';
import { Act, Form, Page, Section, Tiles, rd, type Block } from './kit';

// Cards: the card program, in the site's eight views (switch with the filter): balances, approvals, declines, cases,
// referral payouts, the leaderboard, broadcasts, physical cards, redemptions, tiers and rules.
interface O { holders: number; signups_today: number; cards: Record<string, number>; balances_cents: number; holds_cents: number; fees_cents: number; topups_today_cents: number; volume_today_cents: number; approval_pct: number | null;
  declines: Array<{ code: string; n: number }>; declines_by_mcc: Array<{ mcc: number; category: string; pct: number; n: number }>; cases_open: number; cases_late: number; referrals_due: number; issuer_failed: number; events_failed: number; events_waiting: number;
  approvals_open: number; deposits_held: number; shipments_open?: number; vault_left: number; issuer_mode: string; last_recon: { at: string; mismatches: number } | null;
  holders_list: Array<{ id: string; name: string; tier: string; balance_cents: number; restricted: boolean; created_at: string }> }
type Appr = { id: string; kind: string; summary: string; at: string; by: string; mine: boolean; decided_at: string | null; approved: boolean | null; decider: string | null; diff: Array<{ label: string; old: string; new: string }>; holder?: string | null };
type Prize = { id: string; month: string; place: number; name: string; active: number; cents: number; status: string; flag: string | null; waiting: boolean; holder: string; by: string | null; paid_at: string | null };
type Ref = { id: number; referrer: string; referred: string; cents: number; status: string; pay_after: string; due_at: string; paid_at: string | null; late: boolean; note: string | null };
type Bc = { id: string; body: string; audience: string; status: string; recipients: number; sent: number; via: string; at: string; by: string; decider: string | null; finished_at: string | null; mine: boolean };
type Red = { id: string; holder: string; kind: string; points: number; value_cents: number; status: string; item: string | null; at: string };
type Ship = { id: string; at: string; tier: string; vault_number: number | null; country: string | null; status: string; tracking: string | null; fee_cents: number; has_address: boolean };
interface Tiers { tiers: Array<Record<string, unknown>>; exclusions: Array<{ mcc: number; reason: string; active: boolean }>; declines: Array<{ code: string; reason: string; fix: string }>; vault: Array<{ number: number; status: string; holder: string | null }> }
const VIEWS: Array<[string, string]> = [['overview', 'Overview'], ['approvals', 'Approvals'], ['referrals', 'Referral payouts'], ['leaderboard', 'Leaderboard'], ['broadcasts', 'Broadcasts'], ['shipments', 'Physical cards'], ['redemptions', 'Redemptions'], ['rules', 'Tiers and rules']];
const AUDIENCES: Array<[string, string]> = [['all', 'Everyone who switched news on'], ['active_30d', 'Paid with the card in the last 30 days'], ['piglet', 'Piglet'], ['truffle', 'Truffle'], ['vault', 'Vault']];
const future = (iso: string) => Date.parse(iso) > Date.now();
type Fl = { title: string; options: Array<[string, string]>; value: string; onChange: (v: string) => void };

/** Opens a cardholder's page. */
function usePerson() { const { push } = useNav(); return (id: string) => push('StaffCardholdersItem', { id }); }

export function AdminCards({ view: asked, q }: { view?: string; q?: string }) {
  const [view, setView] = useState(partOf(VIEWS, asked, 'overview'));
  const filter: Fl = { title: 'View', options: VIEWS, value: view, onChange: setView };
  switch (view) {
    case 'approvals': return <Approvals filter={filter} />;
    case 'referrals': return <Referrals filter={filter} />;
    case 'leaderboard': return <Leaderboard filter={filter} />;
    case 'broadcasts': return <Broadcasts filter={filter} />;
    case 'shipments': return <Shipments filter={filter} />;
    case 'redemptions': return <Redemptions filter={filter} />;
    case 'rules': return <Rules filter={filter} />;
    default: return <Overview filter={filter} first={q ?? ''} />;
  }
}
const intro = (hint: string): Block => ({ id: 'intro', node: <Section title="Cards" hint={hint} /> });

function Overview({ filter, first }: { filter: Fl; first: string }) {
  const { push } = useNav(), go = useGo(), person = usePerson();
  const [q, setQ] = useState(first), [sent, setSent] = useState(first);
  return <Page filter={filter} deps={[sent]} load={() => rd<O>('card_overview', { q: sent })} empty={{ title: 'No cardholders yet.' }}
    intro={<>{([['Issuer simulator', '/admin/cards/simulator'], ['Status page', '/admin/status'], ['Cases', '/staff/cases'], ['Disputes', '/staff/disputes']] as const).map(([l, to]) => <Row key={to} title={l} onPress={() => (to.startsWith('/staff') ? go(to) : push(to === '/admin/status' ? 'AdminStatus' : 'AdminCardsSimulator'))} />)}</>}
    blocks={(o) => [
      intro('The card program: balances, approvals, declines, cases, referral payouts, tiers and rules. Rules that move money or change tiers need a second Admin.'),
      ...(o.issuer_mode !== 'live' ? [{ id: 'mode', node: <Note kind="warn">{`Issuer mode is ${o.issuer_mode}. ${o.issuer_mode === 'fake' ? 'Everything is test data from the test issuer.' : 'Card features are off.'} The live issuer connection starts once its API is shared.`}</Note> }] : []),
      { id: 'tiles', node: <Tiles items={[{ k: 'Cardholders', v: o.holders }, { k: 'Sign-ups today', v: o.signups_today }, { k: 'Balances', v: usd(o.balances_cents) }, { k: 'Held for payments', v: usd(o.holds_cents) },
        { k: 'Top-ups today', v: usd(o.topups_today_cents) }, { k: 'Spend today', v: usd(o.volume_today_cents) }, { k: 'Approved today', v: o.approval_pct === null ? 'none yet' : `${o.approval_pct}%` }, { k: 'Funding fees earned', v: usd(o.fees_cents) },
        { k: 'Open cases', v: o.cases_open, warn: o.cases_late > 0, onPress: () => go('/staff/cases') }, { k: 'Late cases', v: o.cases_late, warn: o.cases_late > 0, onPress: () => go('/staff/cases?status=late') }, { k: 'Referral payouts due soon', v: o.referrals_due, warn: o.referrals_due > 0, onPress: () => filter.onChange('referrals') },
        { k: 'Waiting for a second Admin', v: o.approvals_open, warn: o.approvals_open > 0, onPress: () => filter.onChange('approvals') }, { k: 'Deposits on hold', v: o.deposits_held, warn: o.deposits_held > 0 }, { k: 'Issuer commands failed', v: o.issuer_failed, warn: o.issuer_failed > 0 },
        { k: 'Issuer events failed', v: o.events_failed, warn: o.events_failed > 0 }, { k: 'Vault cards left', v: o.vault_left }, { k: 'Physical cards to send', v: o.shipments_open ?? 0, warn: (o.shipments_open ?? 0) > 0, onPress: () => filter.onChange('shipments') }]} /> },
      { id: 'cards', node: <P quiet>{`Cards: ${Object.entries(o.cards).map(([k, v]) => `${label(k)} ${v}`).join(', ') || 'none'}. Last reconciliation: ${o.last_recon ? `${when(o.last_recon.at)}, ${o.last_recon.mismatches} mismatches` : 'not run yet'}`}</P> },
      { id: 'dec', node: <Section title="Declines (7 days)">{o.declines.length ? o.declines.map((d) => <Row key={d.code} title={declineWord(d.code)} trailing={String(d.n)} />) : <P quiet>No declines.</P>}</Section> },
      { id: 'mcc', node: <Section title="Decline rate by kind of shop (30 days)">{o.declines_by_mcc.length ? o.declines_by_mcc.map((d) => <Row key={d.mcc} title={`${d.mcc} ${d.category}`} trailing={`${d.pct}% of ${d.n}`} />) : <P quiet>Not enough payments yet.</P>}</Section> },
      { id: 'search', node: <Section title="Cardholders"><Field label="Email, @handle, code or id" value={q} onChangeText={setQ} autoCapitalize="none" returnKeyType="search" onSubmitEditing={() => setSent(q.trim())} /><Button title="Search" kind="quiet" onPress={() => setSent(q.trim())} /></Section> },
      ...o.holders_list.map((h) => ({ id: h.id, find: `${h.name} ${h.tier}`, node: <Row title={h.name} detail={`${label(h.tier)}, joined ${when(h.created_at)}${h.restricted ? ', restricted' : ''}`} trailing={usd(h.balance_cents)} onPress={() => person(h.id)} /> }))]} />;
}

function Approvals({ filter }: { filter: Fl }) {
  const person = usePerson();
  return <Page filter={filter} load={() => rd<Appr[]>('card_approvals')} empty={{ title: 'Nothing is waiting.' }} blocks={(rows, reload) => [
    intro('Waiting for a second Admin: balance corrections, returned balances, refunds, leaderboard prizes, payments recorded by hand and partner payouts above the limit (added up over 24 hours) or in a currency without a rate today, joined accounts that hold money, held deposits, tier rules, broadcasts and settings about money. The Admin who asked cannot approve.'),
    ...rows.map((a) => ({ id: a.id, find: a.summary, node: (
      <Section title={a.summary} hint={`${APPROVAL[a.kind] ?? label(a.kind)}. Asked by ${a.by}, ${when(a.at)}`}>
        {(a.diff ?? []).map((d) => <P key={d.label}>{`${d.label}: ${d.old} to ${d.new}`}</P>)}
        {a.holder ? <Button title="Open the cardholder" kind="quiet" onPress={() => person(a.holder!)} /> : null}
        {a.decided_at ? <P>{a.decider ? `${a.approved ? 'Approved' : 'Refused'} by ${a.decider}` : 'Closed: it was stopped before anybody decided'}</P> : a.mine ? <P quiet>Another Admin decides.</P> : <>
          <Act kind="primary" title="Approve" name="card_approval_decide" p={{ id: a.id, approve: true }} done="Approved and applied." confirm={`${a.summary}. This is applied at once.`} onDone={reload} />
          <Act title="Refuse" name="card_approval_decide" p={{ id: a.id, approve: false }} done="Refused." confirm="The change is dropped. The Admin who asked has to ask again." onDone={reload} /></>}
      </Section>) }))]} />;
}

function Referrals({ filter }: { filter: Fl }) {
  const person = usePerson();
  return <Page filter={filter} load={() => rd<Ref[]>('card_referrals')} empty={{ title: 'No referral earnings yet.' }} blocks={(rows, reload) => [
    intro('Referral payouts are paid into the referrer\'s card balance after the refund window, always within 14 days of the referred purchase. Finance gets a to-do 2 days before any unpaid one is due.'),
    ...rows.map((e) => ({ id: String(e.id), find: `${e.referrer} ${e.status}`, node: (
      <Section title={usd(e.cents)} hint={`Referrer ${e.referrer.slice(0, 8)}, ${label(e.status)}${e.late ? ', late' : ''}, ${e.paid_at ? `paid ${when(e.paid_at)}` : `due ${when(e.due_at)}`}`}>
        <Button title="Open the referrer" kind="quiet" onPress={() => person(e.referrer)} />
        {e.status === 'pending' ? <Act title="Hold" name="card_referral_set" p={{ id: e.id, status: 'held', note: 'Held for review' }} done="Held." onDone={reload} /> : e.status === 'held' ? <Act title="Release" name="card_referral_set" p={{ id: e.id, status: 'pending' }} done="Released." onDone={reload} /> : null}
      </Section>) }))]} />;
}

function Redemptions({ filter }: { filter: Fl }) {
  return <Page filter={filter} load={() => rd<Red[]>('card_redemptions')} empty={{ title: 'No redemptions yet.' }} blocks={(rows, reload) => [
    intro('Redemptions of points.'),
    ...rows.map((r) => ({ id: r.id, find: `${r.kind} ${r.item ?? ''} ${r.status}`, node: (
      <Section title={`${label(r.kind)}${r.item ? `: ${r.item}` : ''}`} hint={`${when(r.at)}, ${r.points.toLocaleString('en-US')} points, ${usd(r.value_cents)}, ${label(r.status)}`}>
        {r.kind === 'merch' && r.status === 'requested' ? <>
          <Act title="Sent" tier="staff" name="card_merch_done" p={{ id: r.id }} done="Marked sent." confirm="Only after the parcel has left. The person is told." onDone={reload} />
          <Act title="Cannot send" tier="staff" name="card_merch_done" p={{ id: r.id, cancel: true }} done="Points returned." confirm="The order ends and the points go back to the person." onDone={reload} /></> : null}
      </Section>) }))]} />;
}

interface Board { month: string; rows: Array<{ rank: number; name: string; active: number; earned: string; holder: string }>; prizes: { text: string; rows: Prize[] } }
async function board(): Promise<Answer<Board>> {
  const [b, z] = await Promise.all([rd<Omit<Board, 'prizes'>>('card_leaderboard', {}, 'staff'), rd<Board['prizes']>('card_prizes')]);
  return !b.ok ? b : !z.ok ? z : { ...b, data: { ...b.data, prizes: z.data } };
}
function Leaderboard({ filter }: { filter: Fl }) {
  const person = usePerson();
  return <Page filter={filter} load={board} blocks={(d, reload) => [
    intro(`Referral leaderboard, ${d.month}. Opt-in only, under the names people chose. ${d.prizes.text} Social posts may name only these people.`),
    ...(d.rows.length ? d.rows.map((r) => ({ id: r.holder, find: r.name, node: <Row title={`${r.rank}. ${r.name}`} detail={`${r.active} active friends`} trailing={r.earned} onPress={() => person(r.holder)} /> })) : [{ id: 'nobody', node: <P quiet>Nobody has opted in with an active friend this month.</P> }]),
    { id: 'prizes', node: <Section title="Prizes" hint="Made on the first of each month for the month before. Once you approve a prize here, it lands on the card balance within a minute. Above the limit of one Admin (added up over 24 hours) a second Admin approves it too. The amounts are the setting &quot;Leaderboard prizes&quot;." /> },
    ...(d.prizes.rows.length ? d.prizes.rows.map((r) => ({ id: r.id, find: `${r.name} ${r.month} ${r.status}`, node: (
      <Section title={`${usd(r.cents)} for ${r.name}`} hint={`${r.month}, place ${r.place}, ${r.active} active friends. ${r.flag ?? 'Check: clear.'}`}>
        <Button title="Open the cardholder" kind="quiet" onPress={() => person(r.holder)} />
        {r.waiting ? <Row title="Waiting for a second Admin" onPress={() => filter.onChange('approvals')} /> : r.status !== 'waiting' ? <P>{`${label(r.status)}${r.by ? ` by ${r.by}` : ''}${r.paid_at ? `, ${when(r.paid_at)}` : ''}`}</P> : <>
          <Act kind="primary" title="Approve" name="card_prize_decide" p={{ id: r.id, approve: true }} done="Approved. It is paid within a minute." confirm={`${usd(r.cents)} goes to the card balance of ${r.name} within a minute. Above the limit of one Admin, a second Admin decides first.`} onDone={reload} />
          <Act title="Decline" name="card_prize_decide" p={{ id: r.id, approve: false }} done="Declined." confirm={`${r.name} gets no prize for ${r.month}.`} onDone={reload} /></>}
      </Section>) })) : [{ id: 'none', node: <P quiet>No prizes yet. The first list is made after a month with someone on the board.</P> }])]} />;
}

function Broadcasts({ filter }: { filter: Fl }) {
  const prev: FieldDef[] = [{ key: 'audience', label: 'Audience', kind: 'select', options: AUDIENCES, init: 'all' }, { key: 'body', label: 'Message (10 to 1,500 characters)', kind: 'long', required: true }];
  const [preview, setPreview] = useState<string | null>(null);
  return <Page filter={filter} load={() => rd<Bc[]>('card_broadcasts')} empty={{ title: 'No broadcasts yet.' }}
    create={{ title: 'New broadcast', render: (close) => <>
      <P quiet>A Telegram message to cardholders who switched news on. See the audience and the exact text first; a second Admin approves it; it goes out at the per-minute cap. Three a day at most. Links only to piggybank.cards or the official bot. No promises of returns. The opt-out line and the safety line are added for you.</P>
      <Form fields={prev} name="card_broadcast_new" submit="Ask a second Admin to approve" done="Waiting for a second Admin." onDone={close} />
      <Section title="Preview">
        <Form fields={prev} name="card_broadcast_preview" submit="Preview" done="Preview ready below." reset={false} call={async (p) => { const r = await rd<{ recipients: number; text: string; minutes: number }>('card_broadcast_preview', p); if (r.ok) setPreview(`${r.data.recipients} people, about ${r.data.minutes} min to send. Exactly what they get:\n\n${r.data.text}`); return r; }} />
        {preview ? <P>{preview}</P> : null}</Section></> }}
    blocks={(rows, reload) => [
      intro('Broadcasts to cardholders. The same works in the bot: /a_broadcast.'),
      ...rows.map((b) => ({ id: b.id, find: `${b.body} ${b.audience} ${b.status}`, node: (
        <Section title={b.body.slice(0, 140)} hint={`${when(b.at)}, ${label(b.audience)}, ${label(b.status)}${b.status === 'sending' || b.status === 'sent' ? `: ${b.sent} of ${b.recipients}` : ` (${b.recipients} people)`}, by ${b.by}${b.decider ? `, decided by ${b.decider}` : ''}`}>
          {['waiting', 'approved', 'sending'].includes(b.status) ? <Act title="Stop" name="card_broadcast_cancel" p={{ id: b.id }} done="Stopped." confirm="Nobody else gets this message. It cannot start again." onDone={reload} /> : null}
        </Section>) }))]} />;
}

function Address({ id }: { id: string }) {
  const [a, setA] = useState<string[] | null | undefined>(undefined);
  return <>
    <Act title="Open the address" call={() => adminApi.post<{ address: string[] | null }>('/admin/cards/shipment-address', { id })} done="Opened. The opening is logged." onDone={(d) => setA((d as { address: string[] | null }).address)} />
    {a === null ? <P quiet>This order has no address any more (it is deleted 90 days after delivery).</P> : a ? <P>{a.join('\n')}</P> : null}</>;
}
function Shipments({ filter }: { filter: Fl }) {
  return <Page filter={filter} load={() => rd<Ship[]>('card_shipments', {}, 'staff')} empty={{ title: 'No physical card orders yet.' }} blocks={(rows, reload) => [
    intro('Physical cards: each order moves ordered, engraving (Vault only), shipped (with tracking), delivered. Opening an address is logged; it is deleted 90 days after delivery. The cardholder hears at every step.'),
    ...rows.map((r) => ({ id: r.id, find: `${r.tier} ${r.status} ${r.country ?? ''}`, node: (
      <Section title={`${label(r.tier)}${r.vault_number ? ` No. ${String(r.vault_number).padStart(3, '0')}` : ''}`} hint={`${when(r.at)}, to ${r.country ?? ''}, ${label(r.status)}${r.tracking ? ` (${r.tracking})` : ''}, ${r.fee_cents ? usd(r.fee_cents) : 'Free'}`}>
        {r.has_address ? <Address id={r.id} /> : null}
        {r.status === 'ordered' && r.tier === 'vault' ? <Act title="Engraving" name="card_shipment_set" p={{ id: r.id, status: 'engraving' }} onDone={reload} /> : null}
        {['ordered', 'engraving'].includes(r.status) ? <Form fields={[{ key: 'tracking', label: 'Tracking number', required: true }]} name="card_shipment_set" set={{ id: r.id, status: 'shipped' }} submit="Shipped" done="Saved. The cardholder is told." confirm="Check the tracking number. The cardholder is told at once." onDone={reload} /> : null}
        {r.status === 'shipped' ? <Act title="Delivered" name="card_shipment_set" p={{ id: r.id, status: 'delivered' }} onDone={reload} /> : null}
        {['ordered', 'engraving'].includes(r.status) ? <Act title="Cancel and refund" name="card_shipment_set" p={{ id: r.id, status: 'cancelled' }} done="Cancelled." confirm="The order ends and the fee goes back to the balance. The cardholder is told." onDone={reload} /> : null}
      </Section>) }))]} />;
}

function Rules({ filter }: { filter: Fl }) {
  const person = usePerson();
  return <Page filter={filter} load={() => rd<Tiers>('card_tiers')} empty={{ title: 'No rules' }} blocks={(t, reload) => {
    const current = new Map<string, Record<string, unknown>>();
    for (const x of t.tiers) if (!current.has(String(x.key)) && !future(String(x.effective_from))) current.set(String(x.key), x);
    const mcc: FieldDef[] = [{ key: 'mcc', label: 'Shop code (MCC, 4 digits)', kind: 'digits', as: 'n', min: 0, max: 9999, required: true }, { key: 'reason', label: 'Why', required: true }];
    return [
      intro('Tiers and rules. A tier change is a new version from a date, approved by a second Admin, and listed on the transparency page. Points already earned never change.'),
      ...[...current.values()].map((x) => {
        const key = String(x.key);
        const f = (k: string, l: string, v: unknown, kind: FieldDef['kind'] = 'digits'): FieldDef => ({ key: k, label: l, kind, init: String(v ?? '') });
        const fields: FieldDef[] = [f('points_per_usd', 'Points per $1', x.points_per_usd), f('monthly_cap_pts', 'Monthly points cap (empty: none)', x.monthly_cap_pts), f('referral_bps', 'Referral share (basis points)', x.referral_bps), f('limit_tx_usd', 'Payment limit (USD)', Number(x.limit_tx_cents) / 100), f('limit_day_usd', 'Day limit (USD)', Number(x.limit_day_cents) / 100),
          f('limit_month_usd', 'Month limit (USD)', Number(x.limit_month_cents) / 100), f('qualify_usd', '90-day spend to qualify (USD)', Number(x.qualify_spend_90d_cents) / 100), f('price_usd', 'Price (USD, empty: not for sale)', x.paid_price_cents === null ? '' : Number(x.paid_price_cents) / 100),
          f('virtual_max', 'Virtual cards', x.virtual_max), f('support_hours', 'First reply within (hours)', x.support_hours), f('perks', 'Perks (up to 400 characters)', x.perks, 'long'), f('effective_from', 'From (date, empty: today)', '', 'date')];
        return { id: `tier-${key}`, find: String(x.name), node: <Section title={`${String(x.name)} (version ${String(x.version)})`}><Form fields={fields} name="card_tier_save" set={{ key }} submit={`Propose a change to ${String(x.name)}`} done="Waiting for a second Admin." reset={false} /></Section> };
      }),
      { id: 'mcc-h', node: <Section title="No points on these kinds of shop"><Form fields={mcc} name="card_mcc_set" submit="Exclude" onDone={reload} /></Section> },
      ...t.exclusions.map((x) => ({ id: `mcc-${x.mcc}`, find: `${x.mcc} ${x.reason}`, node: <Section title={`${x.mcc}: ${x.reason}`}><Act title={x.active ? 'Let it earn' : 'Exclude again'} name="card_mcc_set" p={{ mcc: x.mcc, reason: x.reason, active: !x.active }} onDone={reload} /></Section> })),
      { id: 'dec-h', node: <Section title="Decline messages" hint="What the person reads, and the fix. {short} becomes the top-up needed, fee included." /> },
      ...t.declines.map((d) => ({ id: `dec-${d.code}`, find: d.code, node: <Section title={declineWord(d.code)}><Form fields={[{ key: 'reason', label: 'Reason', init: d.reason }, { key: 'fix', label: 'Fix', init: d.fix }]} name="card_decline_set" set={{ code: d.code }} submit="Save" reset={false} onDone={reload} /></Section> })),
      { id: 'vault-h', node: <Section title="Vault cards" hint={`${t.vault.filter((v) => v.status === 'available').length} of ${t.vault.length} available.${t.vault.some((v) => v.holder) ? '' : ' No numbered card is taken yet.'}`} /> },
      ...t.vault.filter((v) => v.holder).map((v) => ({ id: `v-${v.number}`, find: String(v.number), node: <Section title={`No. ${String(v.number).padStart(3, '0')}`} hint={label(v.status)}><Button title="Open the holder" kind="quiet" onPress={() => person(v.holder!)} />{['engraving', 'shipped', 'activated'].map((s) => <Act key={s} title={`Move to ${label(s)}`} name="card_vault_set" p={{ number: v.number, status: s }} onDone={reload} />)}</Section> }))];
  }} />;
}
