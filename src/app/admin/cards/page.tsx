import Link from 'next/link';
import { Do, Head, Rows, Table, Tabs, Tiles, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';
import { APPROVAL, future, label, pts, usd, declineWord } from '@/features/card/format';
import { ActionForm } from '@/components/client';
import type { Ship } from '@/features/card/types';
import { broadcastPreviewAction, shipmentAddressAction } from '@/server/actions/card-admin';

export const metadata = { title: 'Cards' };
interface O { holders: number; signups_today: number; cards: Record<string, number>; balances_cents: number; holds_cents: number; fees_cents: number; topups_today_cents: number; volume_today_cents: number; approval_pct: number | null;
  declines: Array<{ code: string; n: number }>; declines_by_mcc: Array<{ mcc: number; category: string; pct: number; n: number }>; cases_open: number; cases_late: number; referrals_due: number; issuer_failed: number; events_failed: number; events_waiting: number;
  approvals_open: number; deposits_held: number; shipments_open?: number; vault_left: number; issuer_mode: string; last_recon: { at: string; mismatches: number } | null;
  holders_list: Array<{ id: string; name: string; tier: string; balance_cents: number; restricted: boolean; created_at: string }> }
type Appr = { id: string; kind: string; summary: string; at: string; by: string; mine: boolean; decided_at: string | null; approved: boolean | null; decider: string | null; diff: Array<{ label: string; old: string; new: string }>; holder: string | null };
type Ref = { id: number; referrer: string; referred: string; cents: number; status: string; pay_after: string; due_at: string; paid_at: string | null; late: boolean; note: string | null };
type Bc = { id: string; body: string; audience: string; status: string; recipients: number; sent: number; via: string; at: string; by: string; decider: string | null; finished_at: string | null; mine: boolean };
type Red = { id: string; holder: string; kind: string; points: number; value_cents: number; status: string; item: string | null; at: string };
interface Tiers { tiers: Array<Record<string, unknown>>; exclusions: Array<{ mcc: number; reason: string; active: boolean }>; declines: Array<{ code: string; reason: string; fix: string }>; vault: Array<{ number: number; status: string; holder: string | null }> }

export default async function Page({ searchParams }: { searchParams: Promise<{ view?: string; q?: string }> }) {
  const sp = await searchParams, view = sp.view ?? 'overview', path = '/admin/cards';
  return (<>
    <Head title="Cards" purpose="Balances, approvals, declines, cases, referral payouts, tiers and rules." more="Rules that move money or change tiers need a second Admin." topics={['cases', 'settings']}>
      <p><Link href="/admin/cards/simulator">Issuer simulator</Link> · <Link href="/admin/status">Status page</Link> · <Link href="/staff/cases">Cases</Link> · <Link href="/staff/disputes">Disputes</Link></p></Head>
    <Tabs base={path} name="view" value={view} options={[['overview', 'Overview'], ['approvals', 'Approvals'], ['referrals', 'Referral payouts'], ['leaderboard', 'Leaderboard'], ['broadcasts', 'Broadcasts'], ['shipments', 'Physical cards'], ['redemptions', 'Redemptions'], ['rules', 'Tiers and rules']]} />
    {view === 'overview' && <Overview q={sp.q ?? ''} />}
    {view === 'approvals' && <Approvals path={`${path}?view=approvals`} />}
    {view === 'referrals' && <Referrals path={`${path}?view=referrals`} />}
    {view === 'redemptions' && <Redemptions path={`${path}?view=redemptions`} />}
    {view === 'leaderboard' && <Leaderboard path={path} />}
    {view === 'broadcasts' && <Broadcasts path={`${path}?view=broadcasts`} />}
    {view === 'shipments' && <Shipments path={`${path}?view=shipments`} />}
    {view === 'rules' && <Rules path={`${path}?view=rules`} />}
  </>);
}

async function Overview({ q }: { q: string }) {
  const o = await read<O>('admin', 'card_overview', { q }), faults = o.referrals_due + o.deposits_held + o.issuer_failed + o.events_failed + (o.shipments_open ?? 0);
  return (<>
    {o.issuer_mode !== 'live' && <p className="alert is-info">Issuer mode is {o.issuer_mode}. {o.issuer_mode === 'fake' ? 'Everything is test data from the test issuer.' : 'Card features are off.'} The live issuer connection starts once its API is shared.</p>}
    <Tiles items={[{ k: 'Cardholders', v: o.holders }, { k: 'Balances', v: usd(o.balances_cents) }, { k: 'Late cases', v: o.cases_late, href: '/staff/cases?status=late', warn: o.cases_late > 0 }, { k: 'Waiting for a second Admin', v: o.approvals_open, href: '/admin/cards?view=approvals', warn: o.approvals_open > 0 }]} />
    <details className="fold" open={faults > 0}><summary>More numbers</summary>
    {/* density-allow: the other figures of the card program, one press away */}
    <Tiles items={[{ k: 'Sign-ups today', v: o.signups_today }, { k: 'Held for payments', v: usd(o.holds_cents) },
      { k: 'Top-ups today', v: usd(o.topups_today_cents) }, { k: 'Spend today', v: usd(o.volume_today_cents) }, { k: 'Approved today', v: o.approval_pct === null ? 'none yet' : `${o.approval_pct}%` }, { k: 'Funding fees earned', v: usd(o.fees_cents) },
      { k: 'Open cases', v: o.cases_open, href: '/staff/cases', warn: o.cases_late > 0 },
      { k: 'Referral payouts due soon', v: o.referrals_due, href: '/admin/cards?view=referrals', warn: o.referrals_due > 0 },
      { k: 'Deposits on hold', v: o.deposits_held, warn: o.deposits_held > 0 }, { k: 'Issuer commands failed', v: o.issuer_failed, warn: o.issuer_failed > 0 }, { k: 'Issuer events failed', v: o.events_failed, warn: o.events_failed > 0 },
      { k: 'Vault cards left', v: o.vault_left }, { k: 'Physical cards to send', v: o.shipments_open ?? 0, href: '/admin/cards?view=shipments', warn: (o.shipments_open ?? 0) > 0 }]} /></details>
    <p className="hint">Cards: {Object.entries(o.cards).map(([k, v]) => `${label(k)} ${v}`).join(' · ') || 'none'} · Last reconciliation: {o.last_recon ? `${when(o.last_recon.at)}, ${o.last_recon.mismatches} mismatches` : 'not run yet'}</p>
    {/* density-allow: the sections of eight views; one view shows at a time */}
    <section className="panel"><h2>Declines (7 days)</h2><Table rows={o.declines} rowKey={(d) => d.code ?? 'x'} empty="No declines." cols={[{ label: 'Reason', cell: (d) => declineWord(d.code ?? '') }, { label: 'Count', cell: (d) => d.n }]} />
      <h3>Decline rate by kind of shop (30 days)</h3><Table rows={o.declines_by_mcc} rowKey={(d) => String(d.mcc)} empty="Not enough payments yet." cols={[{ label: 'MCC', cell: (d) => `${d.mcc} ${d.category}` }, { label: 'Declined', cell: (d) => `${d.pct}% of ${d.n}` }]} /></section>
    <section className="panel"><h2>Cardholders</h2>
      <form method="get" className="row"><input type="hidden" name="view" value="overview" /><label className="sr" htmlFor="q">Search</label><input className="input" id="q" name="q" defaultValue={q} placeholder="email, @handle, code or id" /><button className="btn btn--sm" type="submit">Search</button></form>
      <Table list={{ find: false }} rows={o.holders_list} rowKey={(h) => h.id} empty="No cardholders yet." cols={[{ label: 'Who', cell: (h) => <Link href={`/staff/cardholders/${h.id}`}>{h.name}</Link> }, { label: 'Tier', cell: (h) => label(h.tier) }, { label: 'Balance', cell: (h) => usd(h.balance_cents) },
        { label: 'Joined', cell: (h) => when(h.created_at) }, { label: 'Note', cell: (h) => (h.restricted ? <span className="badge badge--hot">Restricted</span> : '') }]} /></section>
  </>);
}
async function Approvals({ path }: { path: string }) {
  const rows = await read<Appr[]>('admin', 'card_approvals');
  return (<section className="panel"><h2>Waiting for a second Admin</h2><p className="hint">Corrections, returns, refunds, prizes, payments recorded by hand and partner payouts above the limit (24 hours added up) or in a currency without a rate today, joined accounts that hold money, held deposits, tier rules, broadcasts and money settings. The Admin who asked cannot approve.</p>
    {rows.length === 0 ? <p className="empty">Nothing is waiting.</p> : <Rows id="card-approvals" className="acc-list">{rows.map((a) => <li key={a.id} className="acc-row"><div>
      <p><span className="badge">{APPROVAL[a.kind] ?? label(a.kind)}</span> {a.summary}{a.holder && <> <Link href={`/staff/cardholders/${a.holder}`}>Open the cardholder</Link></>}</p>
      {a.diff.length > 0 && <ul className="acc-diff">{a.diff.map((d) => <li key={d.label}>{d.label}: <del>{d.old}</del> to <strong>{d.new}</strong></li>)}</ul>}
      <p className="hint">Asked by {a.by}, {when(a.at)}{a.decided_at ? (a.decider ? `. ${a.approved ? 'Approved' : 'Refused'} by ${a.decider}` : '. Closed: it was stopped before anybody decided') : a.mine ? '. Another Admin decides' : ''}</p></div>
      {!a.decided_at && !a.mine && <span className="row"><Do tier="admin" name="card_approval_decide" path={path} set={{ id: a.id, approve: true }} submit="Approve" done="Approved and applied." confirm={`${a.summary}. This is applied at once.`} /><Do tier="admin" name="card_approval_decide" path={path} set={{ id: a.id, approve: false }} submit="Refuse" done="Refused." confirm="The change is dropped. The Admin who asked has to ask again." /></span>}</li>)}</Rows>}</section>);
}
async function Referrals({ path }: { path: string }) {
  const rows = await read<Ref[]>('admin', 'card_referrals');
  return (<section className="panel"><h2>Referral payouts</h2><p className="hint">Paid into the referrer&apos;s card balance after the refund window, always within 14 days of the referred purchase. Finance gets a to-do 2 days before any unpaid one is due.</p>
    <Table rows={rows} rowKey={(e) => String(e.id)} empty="No referral earnings yet." cols={[{ label: 'Amount', cell: (e) => usd(e.cents) }, { label: 'Referrer', cell: (e) => <Link href={`/staff/cardholders/${e.referrer}`}>{e.referrer.slice(0, 8)}</Link> },
      { label: 'Status', cell: (e) => <>{label(e.status)}{e.late && <span className="badge badge--hot"> Late</span>}</> }, { label: 'Due', cell: (e) => (e.paid_at ? `paid ${when(e.paid_at)}` : when(e.due_at)) },
      { label: 'Action', cell: (e) => (e.status === 'pending' ? <Do tier="admin" name="card_referral_set" path={path} set={{ id: e.id, status: 'held', note: 'Held for review' }} submit="Hold" done="Held." /> : e.status === 'held' ? <Do tier="admin" name="card_referral_set" path={path} set={{ id: e.id, status: 'pending' }} submit="Release" done="Released." /> : '') }]} /></section>);
}
async function Redemptions({ path }: { path: string }) {
  const rows = await read<Red[]>('admin', 'card_redemptions');
  return (<section className="panel"><h2>Redemptions</h2>
    <Table rows={rows} rowKey={(r) => r.id} empty="No redemptions yet." cols={[{ label: 'When', cell: (r) => when(r.at) }, { label: 'Kind', cell: (r) => `${label(r.kind)}${r.item ? `: ${r.item}` : ''}` }, { label: 'Points', cell: (r) => pts(r.points) }, { label: 'Value', cell: (r) => usd(r.value_cents) },
      { label: 'Status', cell: (r) => (r.kind === 'merch' && r.status === 'requested' ? <span className="row"><Do name="card_merch_done" path={path} set={{ id: r.id }} submit="Sent" done="Marked sent." confirm="Only after the parcel has left. The person is told." /><Do name="card_merch_done" path={path} set={{ id: r.id, cancel: true }} submit="Cannot send" done="Points returned." confirm="The order ends and the points go back to the person." /></span> : label(r.status)) }]} /></section>);
}
async function Rules({ path }: { path: string }) {
  const t = await read<Tiers>('admin', 'card_tiers');
  const current = new Map<string, Record<string, unknown>>();
  for (const x of t.tiers) if (!current.has(String(x.key)) && !future(String(x.effective_from))) current.set(String(x.key), x);
  return (<>
    <section className="panel"><h2>Tiers</h2><p className="hint">A change is a new version from a date, approved by a second Admin, and listed on the transparency page. Points already earned never change.</p>
      {[...current.values()].map((x) => <Do key={String(x.key)} tier="admin" name="card_tier_save" path={path} set={{ key: String(x.key) }} submit={`Propose a change to ${String(x.name)}`} done="Waiting for a second Admin." inline={false}>
        <h3>{String(x.name)} (version {String(x.version)})</h3>
        <div className="factform">{([['points_per_usd', 'Points per $1', x.points_per_usd], ['monthly_cap_pts', 'Monthly points cap (empty: none)', x.monthly_cap_pts], ['referral_bps', 'Referral share (basis points)', x.referral_bps], ['limit_tx_usd', 'Payment limit (USD)', Number(x.limit_tx_cents) / 100], ['limit_day_usd', 'Day limit (USD)', Number(x.limit_day_cents) / 100],
          ['limit_month_usd', 'Month limit (USD)', Number(x.limit_month_cents) / 100], ['qualify_usd', '90-day spend to qualify (USD)', Number(x.qualify_spend_90d_cents) / 100], ['price_usd', 'Price (USD, empty: not for sale)', x.paid_price_cents === null ? '' : Number(x.paid_price_cents) / 100],
          ['virtual_max', 'Virtual cards', x.virtual_max], ['support_hours', 'First reply within (hours)', x.support_hours], ['perks', 'Perks (up to 400 characters)', x.perks], ['effective_from', 'From (date, empty: today)', '']] as const).map(([k, l, v]) =>
          <span key={k} className="field"><label className="label" htmlFor={`${String(x.key)}-${k}`}>{l}</label><input className="input" id={`${String(x.key)}-${k}`} name={k} defaultValue={String(v ?? '')} type={k === 'effective_from' ? 'date' : 'text'} inputMode={k === 'effective_from' || k === 'perks' ? undefined : 'decimal'} /></span>)}</div>
      </Do>)}</section>
    <section className="panel"><h2>No points on these kinds of shop</h2>
      <Table rows={t.exclusions} rowKey={(x) => String(x.mcc)} empty="None." cols={[{ label: 'MCC', cell: (x) => x.mcc }, { label: 'Why', cell: (x) => x.reason }, { label: 'Action', cell: (x) => <Do tier="admin" name="card_mcc_set" path={path} set={{ mcc: x.mcc, reason: x.reason, active: !x.active }} submit={x.active ? 'Let it earn' : 'Exclude again'} done="Saved." /> }]} />
      <Do tier="admin" name="card_mcc_set" path={path} submit="Exclude" done="Saved." inline={false}><label className="label" htmlFor="mcc">Shop code (MCC, 4 digits)</label><input className="input" id="mcc" name="n:mcc" inputMode="numeric" pattern="[0-9]{4}" placeholder="4829" required /><label className="label" htmlFor="mccr">Why</label><input className="input" id="mccr" name="reason" required maxLength={80} /></Do></section>
    <section className="panel"><h2>Decline messages</h2><p className="hint">What the person reads, and the fix. {'{short}'} becomes the top-up needed, fee included.</p>
      {t.declines.map((d) => <Do key={d.code} tier="admin" name="card_decline_set" path={path} set={{ code: d.code }} submit="Save" done="Saved." inline={false}><h3>{declineWord(d.code ?? '')}</h3>
        <div className="factform factform--two"><span className="field"><label className="label" htmlFor={`dr-${d.code}`}>Reason</label><input className="input" id={`dr-${d.code}`} name="reason" defaultValue={d.reason} maxLength={160} /></span><span className="field"><label className="label" htmlFor={`df-${d.code}`}>Fix</label><input className="input" id={`df-${d.code}`} name="fix" defaultValue={d.fix} maxLength={200} /></span></div></Do>)}</section>
    <section className="panel"><h2>Vault cards</h2><p className="hint">{t.vault.filter((v) => v.status === 'available').length} of {t.vault.length} available.</p>
      <Table rows={t.vault.filter((v) => v.holder)} rowKey={(v) => String(v.number)} empty="No numbered card is taken yet." cols={[{ label: 'No.', cell: (v) => String(v.number).padStart(3, '0') }, { label: 'Status', cell: (v) => label(v.status) },
        { label: 'Holder', cell: (v) => <Link href={`/staff/cardholders/${v.holder}`}>{String(v.holder).slice(0, 8)}</Link> }, { label: 'Move to', cell: (v) => <span className="row">{['engraving', 'shipped', 'activated'].map((s) => <Do key={s} tier="admin" name="card_vault_set" path={path} set={{ number: v.number, status: s }} submit={label(s)} done="Saved." />)}</span> }]} /></section>
  </>);
}

const AUDIENCES: Array<[string, string]> = [['all', 'Everyone who switched news on'], ['active_30d', 'Paid with the card in the last 30 days'], ['piglet', 'Piglet'], ['truffle', 'Truffle'], ['vault', 'Vault']];
interface Prize { id: string; month: string; place: number; name: string; active: number; cents: number; status: string; flag: string | null; waiting: boolean; holder: string; by: string | null; decided_at: string | null; paid_at: string | null }
async function Leaderboard({ path }: { path: string }) {
  const [d, z] = await Promise.all([read<{ month: string; rows: Array<{ rank: number; name: string; active: number; earned: string; holder: string }> }>('staff', 'card_leaderboard'), read<{ text: string; rows: Prize[] }>('admin', 'card_prizes')]);
  return (<><section className="panel"><h2>Referral leaderboard, {d.month}</h2><p className="hint">Opt-in only, under the names people chose. {z.text} Social posts may name only these people.</p>
    <Table rows={d.rows} rowKey={(r) => r.holder} empty="Nobody has opted in with an active friend this month." cols={[{ label: 'Rank', cell: (r) => r.rank }, { label: 'Name', cell: (r) => r.name }, { label: 'Active friends', cell: (r) => r.active },
      { label: 'Earned', cell: (r) => r.earned }, { label: 'Account', cell: (r) => <Link href={`/staff/cardholders/${r.holder}`}>Cardholder</Link> }]} /></section>
    <section className="panel"><h2>Prizes</h2><p className="hint">Made on the first of each month for the month before. Once you approve a prize here, it lands on the card balance within a minute.</p><details><summary>Limits and amounts</summary><p className="hint">Above the limit of one Admin (added up over 24 hours) a second Admin approves it too. The amounts are the setting &quot;Leaderboard prizes&quot;.</p></details>
      <Table rows={z.rows} rowKey={(r) => r.id} empty="No prizes yet. The first list is made after a month with someone on the board." cols={[{ label: 'Month', cell: (r) => r.month }, { label: 'Place', cell: (r) => r.place }, { label: 'Name', cell: (r) => <Link href={`/staff/cardholders/${r.holder}`}>{r.name}</Link> },
        { label: 'Friends', cell: (r) => r.active }, { label: 'Prize', cell: (r) => usd(r.cents) }, { label: 'Check', cell: (r) => r.flag ?? 'Clear' },
        { label: 'Status', cell: (r) => (r.waiting ? <Link href="/admin/cards?view=approvals">Waiting for a second Admin</Link> : r.status === 'waiting' ? <span className="acts"><Do tier="admin" name="card_prize_decide" path={path} set={{ id: r.id, approve: true }} submit="Approve" done="Approved. It is paid within a minute." confirm={`${usd(r.cents)} goes to the card balance of ${r.name} within a minute. Above the limit of one Admin, a second Admin decides first.`} /><Do tier="admin" name="card_prize_decide" path={path} set={{ id: r.id, approve: false }} submit="Decline" done="Declined." confirm={`${r.name} gets no prize for ${r.month}.`} /></span>
          : `${label(r.status)}${r.by ? ` by ${r.by}` : ''}${r.paid_at ? `, ${when(r.paid_at)}` : ''}`) }]} /></section></>);
}
async function Broadcasts({ path }: { path: string }) {
  const rows = await read<Bc[]>('admin', 'card_broadcasts');
  return (<>
    <section className="panel"><h2>New broadcast</h2><p className="hint">A Telegram message to cardholders who switched news on, three a day at most. Preview it first; a second Admin approves it, then it goes out in steps. In the bot: /a_broadcast.</p>
      <Do tier="admin" name="card_broadcast_new" path={path} submit="Ask a second Admin to approve" done="Waiting for a second Admin." inline={false}>
        <label className="label" htmlFor="bc-aud">Audience</label><select className="input" id="bc-aud" name="audience" defaultValue="all">{AUDIENCES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <label className="label" htmlFor="bc-body">Message (10 to 1,500 characters)</label><textarea className="input" id="bc-body" name="body" required minLength={10} maxLength={1500} rows={5} />
        <p className="hint">Links only to piggybank.cards or the official bot. No promises of returns. The opt-out line and the safety line are added for you.</p></Do>
      <BroadcastPreview /></section>
    <section className="panel"><h2>Broadcasts</h2>
      <Table rows={rows} rowKey={(b) => b.id} empty="No broadcasts yet." cols={[{ label: 'When', cell: (b) => when(b.at) }, { label: 'Message', cell: (b) => <span style={{ overflowWrap: 'anywhere' }}>{b.body.slice(0, 140)}</span> },
        { label: 'Audience', cell: (b) => label(b.audience) }, { label: 'Status', cell: (b) => `${label(b.status)}${b.status === 'sending' || b.status === 'sent' ? `: ${b.sent} of ${b.recipients}` : ` (${b.recipients} people)`}` },
        { label: 'By', cell: (b) => `${b.by}${b.decider ? `, decided by ${b.decider}` : ''}` },
        { label: 'Action', cell: (b) => (['waiting', 'approved', 'sending'].includes(b.status) ? <Do tier="admin" name="card_broadcast_cancel" path={path} set={{ id: b.id }} submit="Stop" done="Stopped." confirm="Nobody else gets this message. It cannot start again." /> : '') }]} /></section>
  </>);
}
/** The audience preview: how many people, and the exact text, before asking for approval. */
async function BroadcastPreview() {
  return (<details style={{ marginTop: 16 }}><summary>Preview the audience and the text</summary>
    <ActionForm action={broadcastPreviewAction} submit="Preview">
      <label className="label" htmlFor="bp-aud">Audience</label><select className="input" id="bp-aud" name="audience" defaultValue="all">{AUDIENCES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      <label className="label" htmlFor="bp-body">Message</label><textarea className="input" id="bp-body" name="body" required minLength={10} maxLength={1500} rows={4} /></ActionForm></details>);
}
async function Shipments({ path }: { path: string }) {
  const rows = await read<Ship[]>('staff', 'card_shipments');
  return (<section className="panel"><h2>Physical cards</h2><p className="hint">Each order moves ordered, engraving (Vault only), shipped (with tracking), delivered. Opening an address is logged; it is deleted 90 days after delivery. The cardholder hears at every step.</p>
    <Table rows={rows} rowKey={(r) => r.id} empty="No physical card orders yet." cols={[{ label: 'Ordered', cell: (r) => when(r.at) }, { label: 'Card', cell: (r) => `${label(r.tier)}${r.vault_number ? ` No. ${String(r.vault_number).padStart(3, '0')}` : ''}` },
      { label: 'To', cell: (r) => r.country ?? '' }, { label: 'Status', cell: (r) => `${label(r.status)}${r.tracking ? ` · ${r.tracking}` : ''}` }, { label: 'Paid', cell: (r) => (r.fee_cents ? usd(r.fee_cents) : 'Free') },
      { label: 'Next', cell: (r) => <span className="stack">
        {r.has_address && <ActionForm action={shipmentAddressAction} submit="Open the address" className="inline" small><input type="hidden" name="id" value={r.id} /></ActionForm>}
        {r.status === 'ordered' && r.tier === 'vault' && <Do tier="admin" name="card_shipment_set" path={path} set={{ id: r.id, status: 'engraving' }} submit="Engraving" done="Saved." />}
        {['ordered', 'engraving'].includes(r.status) && <Do tier="admin" name="card_shipment_set" path={path} set={{ id: r.id, status: 'shipped' }} submit="Shipped" done="Saved. The cardholder is told." confirm="Check the tracking number. The cardholder is told at once."><label className="sr" htmlFor={`tr-${r.id}`}>Tracking</label><input className="input" id={`tr-${r.id}`} name="tracking" placeholder="Tracking number" required minLength={4} maxLength={80} /></Do>}
        {r.status === 'shipped' && <Do tier="admin" name="card_shipment_set" path={path} set={{ id: r.id, status: 'delivered' }} submit="Delivered" done="Saved." />}
        {['ordered', 'engraving'].includes(r.status) && <Do tier="admin" name="card_shipment_set" path={path} set={{ id: r.id, status: 'cancelled' }} submit="Cancel and refund" done="Cancelled." confirm="The order ends and the fee goes back to the balance. The cardholder is told." />}
      </span> }]} /></section>);
}
