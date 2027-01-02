import { door } from '../../session';
import { useAuth } from '../../auth';
import { useLoad } from '../../load';
import { useNav } from '../../nav';
import { label, leadName, usd } from '../../staff';
import { deskScreen, nextUp, type Channel, type Thread } from '../../desk';
import { Button, P } from '../../ui/ui';
import { Fold, Status, Tap, useGo } from './kit';
import { leadTurn, type Lead } from './StaffLeads';

// What every conversation of the one inbox has beside its messages, whatever the channel: who the person is (the website's right
// pane) and "Send and next", which opens the next one that waits in the list the person came from.
export interface Person { unconfirmed?: boolean; by_address?: boolean; business?: { id: string; name: string } | null; lead: Lead | null; holder: { id: string; name: string; person_only: boolean; status: string; tier: string; balance_cents: number; joined: string; cards: number; cases: Array<{ id: string; number: string; type: string; status: string }> } | null }
/** The list a conversation was opened from. */
export type From = { show?: string; channel?: string };

export function useDesk(channel: Channel, ref: string, from?: From) {
  const { staff } = useAuth();
  const { swap } = useNav();
  const on = !!staff && staff.role !== 'growth';   // a growth person has no inbox
  const { data, reload } = useLoad(async () => {
    if (!on) return { ok: true as const, data: { person: null, next: null } };
    const [p, q] = await Promise.all([door.read<Person | null>('staff', 'desk_person', { channel, ref }), door.read<Thread[]>('staff', 'inbox_all', { show: from?.show ?? 'waiting', channel: from?.channel ?? '' })]);
    return { ok: true as const, data: { person: p.ok ? p.data : null, next: q.ok ? nextUp(q.data ?? [], channel, ref) : null } };
  }, [channel, ref, from?.show, from?.channel, on]);
  const n = data?.next;
  return { person: data?.person ?? null, reload, next: n ? () => { const s = deskScreen(n.channel, n.ref); swap(s.name, { ...s.params, from }); } : undefined };
}

/** Who this is, across the lead and the cardholder account. */
export function PersonFold({ p, onDone }: { p: Person | null; onDone: () => void }) {
  const go = useGo(), { staff } = useAuth();
  const h = p?.holder, l = p?.lead, b = p?.business, turn = l ? leadTurn(l, staff?.staff_id ?? '', staff?.role === 'admin' || staff?.role === 'super_admin') : null;
  return (
    <Fold title="Who this is">{(close) => <>
      {!h && !l && !b ? <P quiet>Nothing is known about this person yet. They become a lead when they leave an email or start the bot.</P> : null}
      {p?.by_address && (h || b) ? <P quiet>Found by the email address only. That is no proof that the owner of the account wrote this.</P> : null}
      {h?.person_only || l?.person_only ? <P quiet>Only a person writes to them.</P> : null}
      {h ? <>
        <P>{`Cardholder: ${h.name}`}</P>
        <P quiet>{`Tier ${label(h.tier)} · balance ${usd(h.balance_cents)} · ${h.cards} ${h.cards === 1 ? 'card' : 'cards'} · ${label(h.status)}`}</P>
        <Button title="Open the cardholder" kind="quiet" onPress={() => { close(); go(`/staff/cardholders/${h.id}`); }} />
        {h.cases.map((k) => <Button key={k.id} title={`${k.number} ${label(k.type)}, ${label(k.status).toLowerCase()}`} kind="quiet" onPress={() => { close(); go(`/staff/cases?id=${k.id}`); }} />)}
      </> : null}
      {b ? <P>{`Business: ${b.name}`}</P> : null}
      {l ? <>
        <P>{`Lead: ${leadName(l)}`}</P>
        {p?.unconfirmed ? <P quiet>Address not confirmed. It was typed in a form. Say nothing about an account until the person signs in.</P> : null}
        <Status s={l.level} />
        {l.why ? <P quiet>{l.why}</P> : null}
        <P quiet>{`${label(l.status)} · ${l.owner ? `owner ${l.owner}` : 'no owner yet'}`}</P>
        {turn?.line ? <P quiet>{turn.line}</P> : null}
        {!l.owner_id && !turn?.locked ? <Tap title="Claim this lead" name="lead_claim" set={{ id: l.id }} done="Yours." kind="primary" onDone={onDone} /> : null}
        <Button title="Open the lead" kind="quiet" onPress={() => { close(); go(`/staff/leads/${l.id}`); }} />
      </> : null}
    </>}</Fold>
  );
}
