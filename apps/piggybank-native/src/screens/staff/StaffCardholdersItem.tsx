import { Fragment } from 'react';
import { Button, H1, H2, Note, P } from '../../ui/ui';
import { door } from '../../session';
import { useAuth } from '../../auth';
import { declineWord } from '../../admin-form';
import { label, pts, when, usd } from '../../staff';
import { Bubble, DoForm, Page, Section, Status, Tap, useGo } from './kit';
import { FileLink } from './files';
import { PersonOnly } from './PersonOnly';
import { DataCheckBlock, type CheckIssue } from './DataCheckBlock';

// where a reply arrives: the same words as the site (src/features/portal/reply-note.ts)
const REACH = {
  email: 'Your reply is saved here and sent by email.', telegram: 'Your reply is saved here and sent by Telegram: no email reaches this person.',
  off: 'Your reply is saved in their account only: they switched these messages off.', none: 'Your reply is saved in their account only: no email or Telegram reaches this person.'
} as const;
interface D { cardholder: { id: string; person_only?: boolean; reach?: keyof typeof REACH; email: string | null; status: string; created_at: string; last_sign_in_at: string | null; deletion_requested_at: string | null; delete_due_at?: string | null; erased_at?: string | null; blockers?: string[] | null; terms_accepted: string | null }; lead_id: string | null; data_checks?: CheckIssue[];
  messages: Array<{ id: number; at: string; direction: 'in' | 'out'; body: string; by: string | null; photos?: string[] }> }
interface H { id: string; tier: string; tier_source: string; paid_until: string | null; balance_cents: number; pending_cents: number; points_available: number; points_pending: number; points_hold: string | null; restricted_case: string | null; spend_90d_cents: number;
  cards: Array<{ id: string; kind: string; label: string; status: string; frozen_by: string | null; spent_today: number }>;
  txs: Array<{ id: string; at: string; merchant: string; mcc: number | null; amount_cents: number; status: string; decline_code: string | null }>;
  cases: Array<{ id: string; number: string; type: string; status: string; reason: string }>; disputes: Array<{ id: string; status: string; merchant: string; amount_cents: number }>;
  deposits: Array<{ id: string; asset: string; amount: string; status: string; screening: string; net_cents: number | null; at: string }>; ledger: Array<{ at: string; kind: string; memo: string; cents: number }> }
const REASONS = ['unusual_activity', 'funds_source', 'issuer_request', 'legal_order', 'chargeback_abuse', 'other'];

// One cardholder: their account, the support thread and the card side as the team sees it. No card number exists here to show.
export function StaffCardholdersItem({ id }: { id: string }) {
  const go = useGo();
  const { staff } = useAuth();
  const admin = staff?.role === 'admin' || staff?.role === 'super_admin';
  return (
    <Page<{ d: D | null; h: H | null }> load={async () => {
      const [d, h] = await Promise.all([door.read<D | null>('staff', 'cardholder', { id }), door.read<H | null>('staff', 'card_holder', { id })]);
      return d.ok ? { ok: true, data: { d: d.data, h: h.ok ? h.data : null } } : d;
    }} topics={['support']} empty={{ title: 'That cardholder was not found.' }}>
      {({ d, h }, reload) => {
        if (!d) return <Note kind="bad">That cardholder was not found.</Note>;
        const c = d.cardholder;
        return (<>
          <H1>{c.email ?? 'Telegram cardholder'}</H1>
          <P quiet>{`Status ${label(c.status).toLowerCase()} · joined ${when(c.created_at)} · last sign-in ${when(c.last_sign_in_at) || 'never'} · terms ${c.terms_accepted ?? 'not accepted'}. ${REACH[c.reach ?? 'email']}`}</P>
          <DataCheckBlock issues={d.data_checks} subject="cardholder" id={id} onDone={reload} />
          {d.lead_id ? <Button title="Open their lead" kind="quiet" onPress={() => go(`/staff/leads/${d.lead_id}`)} /> : null}
          {c.erased_at ? <Note kind="ok">{`This account was deleted on ${when(c.erased_at)}. Only its money records are left.`}</Note> : c.delete_due_at ? <Note kind="warn">{`Everything personal is erased on ${when(c.delete_due_at)}, by itself.${c.blockers?.length ? ` It waits for: ${c.blockers.join(' ')}` : ' Nothing is in the way.'}`}</Note> : null}
          {d.messages.map((m) => <Bubble key={m.id} out={m.direction === 'out'} body={m.body} meta={`${m.direction === 'in' ? 'Cardholder' : m.by ?? 'Team'} · ${when(m.at)}`}>{m.photos?.map((f, i) => <FileLink key={f} kind="photo" id={f} title={m.photos!.length > 1 ? `Open photo ${i + 1}` : 'Open the photo'} />)}</Bubble>)}
          {c.status === 'active' ? <Section title="Reply"><DoForm via="act" name="cardholder_reply" set={{ id }} fields={[{ name: 'body', label: 'Reply', kind: 'long', required: true, max: 4000 }]} submit="Send reply" done="Sent." onDone={reload} /></Section> : null}
          {!c.erased_at ? <Section title="Who writes to them"><PersonOnly kind="cardholder" id={id} on={!!c.person_only} onDone={reload} /></Section> : null}
          {h ? <Section title="Card account">
            <P>{`${label(h.tier)} (${label(h.tier_source).toLowerCase()}${h.paid_until ? `, paid until ${when(h.paid_until)}` : ''}) · balance ${usd(h.balance_cents)} · pending ${usd(h.pending_cents)} · points ${pts(h.points_available)} (+${pts(h.points_pending)} pending) · 90-day spend ${usd(h.spend_90d_cents)}`}</P>
            {h.restricted_case ? <><Note kind="warn">Restricted by a case.</Note><Button title="Open the case" kind="quiet" onPress={() => go(`/staff/cases?id=${h.restricted_case}`)} /></> : null}
            {h.points_hold ? <Note kind="warn">{`Points on review: ${h.points_hold}`}</Note> : null}
            <H2>Cards</H2>
            {h.cards.length ? h.cards.map((k) => <P key={k.id}>{`${k.label} · ${label(k.kind)} · ${label(k.status)}${k.frozen_by ? ` by ${label(k.frozen_by).toLowerCase()}` : ''} · today ${usd(k.spent_today)}`}</P>) : <P quiet>No cards.</P>}
            <H2>Recent payments</H2>
            {h.txs.length ? h.txs.slice(0, 15).map((t) => <P key={t.id}>{`${when(t.at)} · ${t.merchant} (${t.mcc ?? '?'}) · ${usd(t.amount_cents)} · ${t.decline_code ? `Declined: ${declineWord(t.decline_code)}` : label(t.status)}`}</P>) : <P quiet>No payments.</P>}
            <H2>Top-ups</H2>
            {h.deposits.length ? h.deposits.map((x) => (<Fragment key={x.id}>
              <P>{`${when(x.at)} · ${x.amount} ${x.asset} · ${label(x.status)} · ${label(x.screening)}${x.net_cents ? ` · ${usd(x.net_cents)}` : ''}`}</P>
              {admin && x.status === 'held' ? <Tap tier="admin" title="Release (second Admin)" name="card_deposit_release" set={{ id: x.id }} done="Waiting for a second Admin." confirm="A second Admin must confirm this release." onDone={reload} /> : null}
            </Fragment>)) : <P quiet>No top-ups.</P>}
            <H2>Cases and disputes</H2>
            {h.cases.map((k) => <Button key={k.id} title={`${k.number} ${label(k.type)} · ${label(k.status)} · ${label(k.reason)}`} kind="quiet" onPress={() => go(`/staff/cases?id=${k.id}`)} />)}
            {h.disputes.map((x) => <P key={x.id}>{`Dispute ${usd(x.amount_cents)} at ${x.merchant}: ${label(x.status)}`}</P>)}
            {!h.cases.length && !h.disputes.length ? <P quiet>None.</P> : null}
            {!h.restricted_case ? <>
              <H2>Freeze this account</H2>
              <P quiet>A safety action: every card freezes now and the person sees a case card with the reason category and the reply deadline.</P>
              <DoForm name="card_freeze_holder" set={{ holder: h.id }} submit="Freeze and open a case" done="Frozen. The case is open." confirm="Every card on this account freezes now." onDone={reload}
                fields={[{ name: 'reason', label: 'Reason category', kind: 'select', required: true, options: REASONS.map((r) => [r, label(r)] as [string, string]) }, { name: 'needs', label: 'What we need from them (they see this)', max: 500, placeholder: 'Nothing yet. We will tell you here.' }]} />
            </> : null}
            {admin ? <>
              <H2>Points review</H2>
              <DoForm tier="admin" name="card_points_hold" set={{ holder: h.id }} submit={h.points_hold ? 'Save (empty releases)' : 'Hold points'} done="Saved." reset={false} onDone={reload} fields={[{ name: 'reason', label: 'Reason they see (empty to release)', initial: h.points_hold ?? '', max: 300 }]} />
              <H2>Balance correction</H2>
              <P quiet>Above $250 a second Admin approves it. Always with a reason; always in the audit log.</P>
              <DoForm tier="admin" name="card_adjust" set={{ holder: h.id }} submit="Correct the balance" done="Saved (or waiting for a second Admin)." confirm="This changes the balance. It is in the audit log." onDone={reload}
                fields={[{ name: 'usd', label: 'Amount in USD (negative takes money off)', kind: 'decimal', required: true }, { name: 'memo', label: 'Why', required: true, min: 5, max: 150 }]} />
            </> : null}
            <H2>Ledger (90 days)</H2>
            {h.ledger.length ? h.ledger.slice(0, 40).map((l, i) => <P key={i}>{`${when(l.at)} · ${l.memo} · ${usd(l.cents)}`}</P>) : <P quiet>No movements.</P>}
          </Section> : <P quiet>No card account yet.</P>}
          {admin && c.status === 'active' ? <Tap tier="admin" title="Close this account" name="cardholder_close" set={{ id }} done="Closed." confirm="This closes the cardholder account." onDone={reload} /> : null}
          {admin && c.delete_due_at && !c.erased_at ? <Tap tier="admin" title="Stop the deletion and keep the account" name="cardholder_keep" set={{ id }} done="Kept. The account is open." confirm="The account stays open and nothing is erased." onDone={reload} /> : null}
          <Status s={c.status} />
        </>);
      }}
    </Page>
  );
}
