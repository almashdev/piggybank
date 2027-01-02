import { stop } from '@almash/kit/time';
import { Fragment, useState } from 'react';
import { Button, H1, H2, Note, P, Row } from '../../ui/ui';
import { door } from '../../session';
import { useAuth } from '../../auth';
import { useLoad } from '../../load';
import { declineWord } from '../../admin-form';
import { label, pts, when, usd } from '../../staff';
import { holderName } from '../../desk';
import { Bubble, DoForm, Page, ReplyForm, Section, Tabs, Tap, Tiles, useGo } from './kit';
import { History } from './History';
import { Marks, PersonFold, useDesk, type From } from './desk';
import { FileLink } from './files';
import { mergeRows, mergeStep, type MergeView } from '../../merge';
import { PersonOnly } from './PersonOnly';
import { DataCheckBlock, type CheckIssue } from './DataCheckBlock';

// where a reply arrives: the same words as the site (src/features/portal/reply-note.ts)
const REACH = {
  email: 'Your reply is saved here and sent by email.', telegram: 'Your reply is saved here and sent by Telegram: no email reaches this person.',
  off: 'Your reply is saved in their account only: they switched these messages off.', none: 'Your reply is saved in their account only: no email or Telegram reaches this person.'
} as const;
interface D { cardholder: { id: string; person_only?: boolean; reach?: keyof typeof REACH; email: string | null; status: string; created_at: string; last_sign_in_at: string | null; deletion_requested_at: string | null; delete_due_at?: string | null; erased_at?: string | null; blockers?: string[] | null; terms_accepted: string | null; close_blocks?: string[] }; lead_id: string | null; data_checks?: CheckIssue[]; remind: boolean;
  messages: Array<{ id: number; at: string; direction: 'in' | 'out'; body: string; by: string | null; photos?: string[] }> }
interface H { id: string; telegram?: string | null; tier: string; tier_source: string; paid_until: string | null; balance_cents: number; pending_cents: number; points_available: number; points_pending: number; points_hold: string | null; restricted_case: string | null; spend_90d_cents: number;
  cards: Array<{ id: string; kind: string; label: string; status: string; frozen_by: string | null; spent_today: number }>;
  txs: Array<{ id: string; at: string; merchant: string; mcc: number | null; amount_cents: number; status: string; decline_code: string | null }>;
  cases: Array<{ id: string; number: string; type: string; status: string; reason: string }>; disputes: Array<{ id: string; status: string; merchant: string; amount_cents: number }>;
  deposits: Array<{ id: string; asset: string; amount: string; status: string; screening: string; net_cents: number | null; at: string; waiting?: boolean }>; ledger: Array<{ at: string; kind: string; memo: string; cents: number }> }
interface Memo { id: number; at: string; body: string; by: string | null }
type Part = { h: H; admin: boolean; reload: () => void; open: (tab: string) => void };
const REASONS = ['unusual_activity', 'funds_source', 'issuer_request', 'legal_order', 'chargeback_abuse', 'other'];
const TABS: Array<[string, string]> = [['', 'Summary'], ['money', 'Money'], ['cards', 'Cards'], ['cases', 'Cases'], ['history', 'History'], ['notes', 'Notes'], ['actions', 'Account actions']];

// One cardholder, in the website's parts: the account at a glance with the support messages, then money, cards, cases, notes and actions.
// No card number exists here to show.
export function StaffCardholdersItem({ id, tab: first, from }: { id: string; tab?: string; from?: From }) {
  const [tab, setTab] = useState(TABS.some(([k]) => k === first) ? first! : '');
  const go = useGo();
  const desk = useDesk('support', id, from);
  const { staff } = useAuth();
  const admin = staff?.role === 'admin' || staff?.role === 'super_admin';
  return (
    <Page<{ d: D | null; h: H | null; m: MergeView | null }> load={async () => {
      const [d, h, m] = await Promise.all([door.read<D | null>('staff', 'cardholder', { id }), door.read<H | null>('staff', 'card_holder', { id }), door.read<MergeView>('staff', 'merge_view', { id })]);
      return d.ok ? { ok: true, data: { d: d.data, h: h.ok ? h.data : null, m: m.ok ? m.data : null } } : d;
    }} topics={['support', 'cases']} empty={{ title: 'That cardholder was not found.' }}>
      {({ d, h, m }, reload) => {
        if (!d) return <Note kind="bad">That cardholder was not found.</Note>;
        const c = d.cardholder, part = h ? { h, admin, reload, open: setTab } : null;
        return (<>
          <H1>{holderName({ email: c.email, telegram: h?.telegram, erased_at: c.erased_at, merged_into: m?.into })}</H1>
          <P quiet>{`${c.erased_at ? 'Deleted' : label(c.status)}${h && !c.erased_at ? ` · ${label(h.tier)}` : ''}${c.person_only ? ' · only a person writes' : ''} · joined ${when(c.created_at)} · last sign-in ${when(c.last_sign_in_at) || 'never'} · terms ${c.terms_accepted ?? 'not accepted'}`}</P>
          {d.lead_id ? <Button title="Open their lead" kind="quiet" onPress={() => go(`/staff/leads/${d.lead_id}`)} /> : null}
          {c.erased_at ? <Note kind="ok">{`This account was deleted on ${stop(when(c.erased_at))} Only its money records are left.`}</Note> : c.delete_due_at ? <Note kind="warn">{`${c.status === 'closed' ? 'Closed.' : `Deletion asked ${stop(when(c.deletion_requested_at))}`} The cards end and everything personal is erased on ${when(c.delete_due_at)}, by itself.${c.blockers?.length ? ` It waits until this is settled: ${c.blockers.join(' ')}` : ' Nothing is in the way.'}`}</Note> : null}
          {m?.into && !c.erased_at ? <><Note kind="ok">{`Joined to ${m.into_name ?? 'another account'}. Everything is there.`}</Note><Button title="Open that account" kind="quiet" onPress={() => go(`/staff/cardholders/${m.into}`)} /></> : null}
          <Tabs name="Sections" value={tab} options={TABS} onChange={setTab} />
          {!h && ['', 'money', 'cards', 'cases'].includes(tab) ? <P quiet>No card account to show yet.</P> : null}
          {tab === '' ? <>
            {part ? <Summary {...part} /> : null}
            <DataCheckBlock issues={d.data_checks} subject="cardholder" id={id} may={d.remind} onDone={reload} />
            <H2>Support messages</H2>
            {!d.messages.length ? <P quiet>No messages yet. Your first message starts the thread.</P> : null}
            {d.messages.map((m) => <Bubble key={m.id} out={m.direction === 'out'} body={m.body} meta={`${m.direction === 'in' ? 'Cardholder' : m.by ?? 'Team'} · ${when(m.at)}`}>{m.photos?.map((f, i) => <FileLink key={f} kind="photo" id={f} title={m.photos!.length > 1 ? `Open photo ${i + 1}` : 'Open the photo'} />)}</Bubble>)}
            {c.status === 'active' ? <Section title="Reply" hint={REACH[c.reach ?? 'email']}><ReplyForm who={desk.person?.lead?.name} via="act" name="cardholder_reply" set={{ id }} fields={[{ name: 'body', label: 'Reply', kind: 'long', required: true, max: 4000 }]} submit="Send reply" done="Sent." onDone={() => { reload(); void desk.reload(); }} next={desk.next} /></Section> : null}
            {(desk.person?.threads?.length ?? 0) > 1 ? <PersonFold p={desk.person} at={desk.at} onDone={desk.reload} /> : null}
            {d.messages.length ? <Marks p={desk.person} at={desk.at} seen={d.messages.at(-1)?.at} onDone={desk.reload} /> : null}
            {!c.erased_at ? <Section title="Who writes to them"><PersonOnly kind="cardholder" id={id} on={!!c.person_only} onDone={reload} /></Section> : null}
          </> : null}
          {tab === 'money' && part ? <Money {...part} /> : null}
          {tab === 'cards' && h ? (h.cards.length ? h.cards.map((k) => <Row key={k.id} title={k.label} detail={`${label(k.kind)} · ${label(k.status)}${k.frozen_by ? ` by ${label(k.frozen_by).toLowerCase()}` : ''}`} trailing={`today ${usd(k.spent_today)}`} />) : <P quiet>No cards yet.</P>) : null}
          {tab === 'cases' && h ? <>
            <H2>Cases</H2>
            {h.cases.length ? h.cases.map((k) => <Row key={k.id} title={`${k.number} · ${label(k.type)}`} detail={label(k.reason)} trailing={label(k.status)} onPress={() => go(`/staff/cases?id=${k.id}`)} />) : <P quiet>No cases.</P>}
            <H2>Disputes</H2>
            {h.disputes.length ? h.disputes.map((x) => <Row key={x.id} title={`${usd(x.amount_cents)} at ${x.merchant}`} trailing={label(x.status)} onPress={() => go(`/staff/disputes?id=${x.id}`)} />) : <P quiet>No disputes.</P>}
          </> : null}
          {tab === 'history' ? <History of={{ holder: id }} /> : null}
          {tab === 'notes' ? <Notes id={id} /> : null}
          {tab === 'actions' ? <>
            {admin && c.status === 'active' ? <ViewIt id={id} name={holderName({ email: c.email, telegram: h?.telegram, erased_at: c.erased_at, merged_into: m?.into })} /> : null}
            {part && c.status === 'active' ? <Actions {...part} /> : null}
            {admin && c.status === 'active' && c.delete_due_at ? <Section title="Stop the deletion" hint="The account stays open and the person is told."><Tap tier="admin" title="Stop the deletion" name="cardholder_keep" set={{ id }} done="Kept. The account is open." onDone={reload} /></Section> : null}
            {m && !m.into && !c.erased_at ? <Merge m={m} id={id} admin={admin} active={c.status === 'active'} reload={reload} /> : null}
            {m?.into ? null : c.erased_at ? <P quiet>Nothing is left to do here. The person can open a new account.</P> : admin ? <Close c={c} reload={reload} /> : null}
          </> : null}
        </>);
      }}
    </Page>
  );
}

/** An Admin sees the person's own pages, read only (the website's "View account"). */
function ViewIt({ id, name }: { id: string; name: string }) {
  const { viewAccount } = useAuth();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const open = async () => { setBusy(true); const bad = await viewAccount(id, name); setErr(bad); setBusy(false); };
  return <Section title="View their account" hint="Opens this person's account pages as they see them, read only, for a short time. Card data stays hidden. Each use is in the audit log."><Button title="View account (read only)" busy={busy} onPress={open} />{err ? <Note kind="bad">{err}</Note> : null}</Section>;
}

function Summary({ h, open }: Part) {
  const go = useGo();
  const cases = h.cases.filter((k) => ['open', 'waiting_on_you'].includes(k.status)).length, held = h.deposits.filter((x) => x.status === 'held').length;
  return (<>
    {h.restricted_case ? <><Note kind="warn">This account is restricted by a case.</Note><Button title="Open the case" kind="quiet" onPress={() => go(`/staff/cases?id=${h.restricted_case}`)} /></> : null}
    {h.points_hold ? <Note kind="warn">{`Points are on review: ${h.points_hold}`}</Note> : null}
    {held ? <><Note kind="warn">{held === 1 ? 'A top-up is held for a check.' : `${held} top-ups are held for a check.`}</Note><Button title="Open Money" kind="quiet" onPress={() => open('money')} /></> : null}
    <Tiles items={[{ k: 'Balance', v: usd(h.balance_cents), onPress: () => open('money') }, { k: 'Pending', v: usd(h.pending_cents) }, { k: 'Spent in 90 days', v: usd(h.spend_90d_cents) }, { k: `Points (${pts(h.points_pending)} on the way)`, v: pts(h.points_available) },
      { k: `Tier, ${label(h.tier_source).toLowerCase()}${h.paid_until ? `, paid until ${when(h.paid_until)}` : ''}`, v: label(h.tier) }, { k: 'Cards in use', v: h.cards.filter((k) => ['active', 'frozen'].includes(k.status)).length, onPress: () => open('cards') }, { k: 'Open cases', v: cases, warn: cases > 0, onPress: () => open('cases') }]} />
  </>);
}

function Money({ h, admin, reload }: Part) {
  return (<>
    <H2>Top-ups</H2>
    {h.deposits.length ? h.deposits.map((x) => (<Fragment key={x.id}>
      <Row title={`${x.amount} ${x.asset}`} detail={`${when(x.at)} · ${label(x.status)} · check: ${label(x.screening).toLowerCase()}${x.status === 'held' && x.waiting ? ' · waiting for a second Admin' : ''}`} trailing={x.net_cents ? usd(x.net_cents) : undefined} />
      {admin && x.status === 'held' && !x.waiting ? <DoForm tier="admin" name="card_deposit_release" set={{ id: x.id }} submit="Ask to release it" kind="quiet" done="Waiting for a second Admin." confirm="A second Admin confirms the release. The money is added to the balance only then." onDone={reload}
        fields={[{ name: 'rate', label: 'Rate in USD (empty: the market rate stored with it)', kind: 'decimal', placeholder: 'Market rate' }]} /> : null}
    </Fragment>)) : <P quiet>No top-ups.</P>}
    <H2>Recent payments</H2>
    {h.txs.length ? h.txs.slice(0, 30).map((t) => <Row key={t.id} title={`${t.merchant}${t.mcc ? ` (${t.mcc})` : ''}`} detail={`${when(t.at)} · ${t.decline_code ? `Declined: ${declineWord(t.decline_code)}` : label(t.status)}`} trailing={usd(t.amount_cents)} />) : <P quiet>No payments.</P>}
    <H2>Balance movements, 90 days</H2>
    {h.ledger.length ? h.ledger.slice(0, 100).map((l, i) => <Row key={i} title={l.memo} detail={when(l.at)} trailing={usd(l.cents)} />) : <P quiet>No movements.</P>}
  </>);
}

/** Notes for the team about this person, newest first. */
function Notes({ id }: { id: string }) {
  const { data, error, reload } = useLoad(() => door.read<Memo[]>('staff', 'holder_notes', { id }), [id]);
  return (<>
    <Section title="Notes for the team" hint="The cardholder never sees these. Write what the next person needs to know. Leave out card numbers and identity documents.">
      <DoForm name="holder_note" set={{ id }} fields={[{ name: 'body', label: 'Note', kind: 'long', required: true, max: 2000 }]} submit="Add note" done="Added." onDone={reload} />
    </Section>
    {error ? <Note kind="bad">{error}</Note> : null}
    {data?.map((n) => <Bubble key={n.id} out body={n.body} meta={`${n.by ?? 'Team'} · ${when(n.at)}`} />)}
  </>);
}

/** Freeze (every team member), points hold and balance correction (Admins). */
function Actions({ h, admin, reload }: Part) {
  const go = useGo();
  return (<>
    {!h.restricted_case ? <Section title="Freeze this account" hint="A safety action: every card freezes now and the person sees a case card with the reason category and the reply deadline.">
      <DoForm name="card_freeze_holder" set={{ holder: h.id }} submit="Freeze and open a case" done="Frozen. The case is open." confirm="Every card of this person stops working at once. The case lifts it again." onDone={reload}
        fields={[{ name: 'reason', label: 'Reason category', kind: 'select', required: true, options: [['', 'Choose the reason'], ...REASONS.map((r) => [r, label(r)] as [string, string])] }, { name: 'needs', label: 'What we need from them (they see this)', max: 500, placeholder: 'Nothing yet. We will tell you here.' }]} />
    </Section> : <Section title="Frozen" hint="The account is restricted. Decide the case to lift it."><Button title="Open the case" kind="quiet" onPress={() => go(`/staff/cases?id=${h.restricted_case}`)} /></Section>}
    {admin ? <>
      <Section title="Points review" hint={h.points_hold ? `On hold now: ${h.points_hold}` : 'Points work as usual.'}>
        <DoForm tier="admin" name="card_points_hold" set={{ holder: h.id }} submit={h.points_hold ? 'Save (empty releases)' : 'Hold points'} done="Saved." reset={false} onDone={reload} fields={[{ name: 'reason', label: 'Reason they see (empty to release)', initial: h.points_hold ?? '', max: 300 }]} />
      </Section>
      <Section title="Correct the balance" hint={`Above the limit in Settings, added up over 24 hours, a second Admin approves it. Always with a reason; always in the audit log. Balance now: ${usd(h.balance_cents)}.`}>
        <DoForm tier="admin" name="card_adjust" set={{ holder: h.id }} submit="Correct the balance" done="Saved (or waiting for a second Admin)." confirm="This changes the balance. It is in the audit log." onDone={reload}
          fields={[{ name: 'usd', label: 'Amount in USD (negative takes money off)', kind: 'signed', required: true }, { name: 'memo', label: 'Why', required: true, min: 5, max: 150 }]} />
      </Section>
    </> : null}
  </>);
}

/** Join a second account of the same person into this one: the person confirms both, an Admin joins, a second Admin approves when money moves. */
function Merge({ m, id, admin, active, reload }: { m: MergeView; id: string; admin: boolean; active: boolean; reload: () => void }) {
  const o = m.open, stays = o?.keep.id === id, go = useGo();
  return (<Section title="Two accounts of one person" hint={o ? undefined : active ? 'For a person who has two accounts, such as one by email and one by Telegram. They confirm it from both: an email address or a name alone proves nothing. This account stays, the other one goes into it.' : 'This account is closed.'}>
    {m.joined.map((x) => <P key={x.id}>{`Another account was joined to this one by ${x.by ?? 'a former member'}${x.approver ? `, approved by ${x.approver}` : ''}, ${when(x.at)}: ${usd(x.moved.balance_cents)}, ${pts(x.moved.points)} points, ${x.moved.cards} ${x.moved.cards === 1 ? 'card' : 'cards'}.`}</P>)}
    {m.emails.length ? <P quiet>{`Also signs in with ${m.emails.join(', ')}.`}</P> : null}
    {o ? <>
      <P>{`${stays ? `This account stays. The other one (${o.drop.name}) goes into it.` : `This account goes into the other one (${o.keep.name}).`} ${mergeStep(o)}`}</P><Button title="Open the other account" kind="quiet" onPress={() => go(`/staff/cardholders/${stays ? o.drop.id : o.keep.id}`)} /><P quiet>{`Asked by ${o.by ?? 'a former member'}: ${stop(o.reason)} It ends by itself on ${stop(when(o.expires_at))}`}</P>
      {mergeRows(o.keep, o.drop).map(([what, a, b, after]) => <Row key={what} title={what} detail={`Stays: ${a}. Goes: ${b}`} trailing={after} />)}
      {o.why.length ? <Note kind="warn">{`They cannot be joined now. ${o.why.join(' ')}`}</Note> : null}
      {admin && o.status === 'proven' && !o.why.length ? <Tap tier="admin" title="Join the two accounts" name="merge_do" set={{ id: o.id }} confirm={`${stays ? 'The other account' : 'This account'} closes and signs out everywhere. Everything it has moves to ${stays ? 'this one' : 'the other one'}. This cannot be undone.${o.money ? ' One of them holds money or points, so a second Admin approves it first.' : ''}`} onDone={reload} /> : null}
      {admin && o.status !== 'waiting' ? <Tap tier="admin" title="Stop it" name="merge_stop" set={{ id: o.id }} done="Stopped. Nothing changed." onDone={reload} /> : null}
    </> : admin && active ? <DoForm tier="admin" name="merge_ask" set={{ id }} submit="Ask the person to confirm" onDone={reload}
      fields={[{ name: 'other', label: 'The other account: full email address, Telegram name or referral code', required: true, max: 254 }, { name: 'reason', label: 'How you know that both belong to one person', required: true, min: 5, max: 300 }]} /> : active ? <P quiet>Only an Admin can join two accounts.</P> : null}
  </Section>);
}

function Close({ c, reload }: { c: D['cardholder']; reload: () => void }) {
  if (c.status === 'closed') return <Section title="This account is closed" hint="Opening it again stops the deletion and lets the person sign in. Ended cards stay ended."><Tap tier="admin" title="Open this account again" name="cardholder_reopen" set={{ id: c.id }} done="Open again." onDone={reload} /></Section>;
  if (c.close_blocks?.length) return <Section title="Close this account"><P>{`It cannot close yet. It still has ${c.close_blocks.join(', ')}.`}</P></Section>;
  return (
    <Section title="Close this account" hint="Ends every card at the issuer and signs the person out everywhere. Everything personal is erased after the holding period; until then an Admin can open the account again.">
      <DoForm name="cardholder_close" kind="quiet" submit="Close this account" done="Closed." confirm="Every card ends at the issuer now, and ended cards stay ended." onDone={reload} fields={[{ name: 'confirm', label: 'Type close to confirm', required: true, max: 10 }]}
        send={async (p) => (String(p.confirm).toLowerCase() === 'close' ? door.do('admin', 'cardholder_close', { id: c.id }) : { ok: false, code: 'refused', error: 'Type close to confirm.' })} />
    </Section>
  );
}
