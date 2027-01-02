import { door } from '../../session';
import { useAuth } from '../../auth';
import { useLoad } from '../../load';
import { useNav } from '../../nav';
import { label, leadName, usd, when } from '../../staff';
import { CHANNELS, deskScreen, nextUp, waited, type Channel, type Thread } from '../../desk';
import { Button, Note, P } from '../../ui/ui';
import { Fold, Status, Tap, useGo } from './kit';
import { leadTurn, type Lead } from './StaffLeads';

// What every conversation of the one inbox has beside its messages, whatever the channel: who the person is (the website's right
// pane) and "Send and next", which opens the next one that waits in the list the person came from.
export interface Person { linked?: { by: string | null; at: string } | null; guess?: { id: string; name: string } | null; taken?: string | null; mine?: boolean; waits?: boolean; done?: boolean;
  threads?: Array<{ channel: Channel; ref: string; since: string | null; last_at: string; line: string | null }>; unconfirmed?: boolean; by_address?: boolean; business?: { id: string; name: string } | null; lead: Lead | null; /** beside an email only who it is: nothing that is in the account */ holder: { id: string; name: string; person_only: boolean; status?: string; tier?: string; balance_cents?: number; joined?: string; cards?: number; cases?: Array<{ id: string; number: string; type: string; status: string }> } | null }
/** The list a conversation was opened from. */
export type From = { show?: string; channel?: string };

export function useDesk(channel: Channel, ref: string, from?: From) {
  const { staff } = useAuth();
  const { swap } = useNav();
  const on = !!staff && staff.role !== 'growth';   // a growth person has no inbox
  const { data, reload } = useLoad(async () => {
    if (!on) return { ok: true as const, data: { person: null, next: null } };
    const [p, q] = await Promise.all([door.read<Person | null>('staff', 'desk_person', { channel, ref }), door.read<Thread[]>('staff', 'inbox_all', { show: from?.show ?? 'waiting', channel: from?.channel ?? '', people: '1' })]);
    return { ok: true as const, data: { person: p.ok ? p.data : null, next: q.ok ? nextUp(q.data ?? [], channel, ref) : null } };
  }, [channel, ref, from?.show, from?.channel, on]);
  const n = data?.next;
  return { at: { channel, ref }, person: data?.person ?? null, reload, next: n ? () => { const s = deskScreen(n.channel, n.ref); swap(s.name, { ...s.params, from }); } : undefined };
}

type At = { channel: Channel; ref: string };
/** Who has this conversation, and whether it still needs an answer. Nothing here is sent to the person. seen: the newest message on the screen, so one that comes
 * while they read still waits. A lead is claimed and released with the buttons of its own screen. */
export function Marks({ p, at, seen, onDone }: { p: Person | null; at: At; seen?: string; onDone: () => void }) {
  if (!p) return null;
  const set = (act: string) => ({ ...at, do: act }), mine = ['telegram', 'email', 'chat', 'support'].includes(at.channel);
  return (<>
    {p.taken && !p.mine ? <Note kind="warn">{`${p.taken} has this conversation. Ask before you answer.`}</Note> : null}
    {mine ? p.mine ? <Tap title="Give it back" name="inbox_mark" set={set('give_back')} done="Given back. Anyone can answer." onDone={onDone} />
      : <Tap key={p.taken ?? ''} title={p.taken ? `Take it from ${p.taken}` : 'Take it'} name="inbox_mark" set={{ ...set('take'), from: p.taken ?? '' }} done="Yours. The agents leave it to you." confirm={p.taken ? `${p.taken} has this conversation now. It becomes yours.` : undefined} onDone={onDone} /> : null}
    {p.waits ? <Tap title="No answer needed" name="inbox_mark" set={{ ...set('no_answer'), at: seen ?? '' }} done="It waits no more. Their next message brings it back." onDone={onDone} /> : null}
    {p.done ? <Tap title="It needs an answer after all" name="inbox_mark" set={set('answer_again')} done="It waits again." onDone={onDone} /> : null}
  </>);
}

/** Who this is, across the lead and the cardholder account, with their other conversations. */
export function PersonFold({ p, at, onDone }: { p: Person | null; at: At; onDone: () => void }) {
  const go = useGo(), { staff } = useAuth();
  const h = p?.holder, l = p?.lead, b = p?.business, others = (p?.threads ?? []).filter((t) => t.channel !== at.channel || t.ref !== at.ref), turn = l ? leadTurn(l, staff?.staff_id ?? '', staff?.role === 'admin' || staff?.role === 'super_admin') : null;
  return (
    <Fold title={p?.guess ? 'Who this is: somebody we know?' : others.length ? `Who this is, and ${others.length} more ${others.length === 1 ? 'conversation' : 'conversations'}` : 'Who this is'}>{(close) => <>
      {p?.guess ? <>
        <P>{p.by_address ? `This came from the address of ${p.guess.name}. The address is not verified: anybody can write one in an email. Ask something only they know.` : `They typed the address or name of ${p.guess.name}. Anyone can type it, so ask something only they know.`}</P>
        <Tap title="Yes, link them" name="inbox_mark" set={{ ...at, do: 'link', holder: p.guess.id }} done="Linked. It is one conversation now." kind="primary" onDone={onDone} />
        <Tap title="Not them" name="inbox_mark" set={{ ...at, do: 'not_them', holder: p.guess.id }} done="Kept apart." onDone={onDone} />
      </> : null}
      {others.map((t) => <Button key={t.channel + t.ref} title={`${CHANNELS[t.channel]}, ${t.since ? `waits ${waited(t.since)}` : when(t.last_at)}`} kind="quiet" onPress={() => { close(); go(`/staff/inbox?open=${t.channel}:${t.ref}`); }} />)}
      {p?.by_address && b ? <P quiet>Found by the email address only. That is no proof that the owner of the account wrote this.</P> : null}
      {!h && !l && !b && !p?.guess ? <P quiet>Nothing is known about this person yet. They become a lead when they leave an email or start the bot.</P> : null}
      {h?.person_only || l?.person_only ? <P quiet>Only a person writes to them.</P> : null}
      {h ? <>
        <P>{`Cardholder: ${h.name}`}</P>
        {h.tier ? <P quiet>{`Tier ${label(h.tier)} · balance ${usd(h.balance_cents ?? 0)} · ${h.cards} ${h.cards === 1 ? 'card' : 'cards'} · ${label(h.status ?? '')}`}</P> : null}
        <Button title="Open the cardholder" kind="quiet" onPress={() => { close(); go(`/staff/cardholders/${h.id}`); }} />
        <Button title="Messages and history" kind="quiet" onPress={() => { close(); go(`/staff/cardholders/${h.id}?tab=history`); }} />
        {p?.linked ? <><P quiet>{`${p.linked.by ?? 'A colleague'} linked this conversation. ${p.by_address ? 'The address is not verified' : 'The person is not signed in here'}: say nothing about the account.`}</P><Tap title="Undo the link" name="inbox_mark" set={{ ...at, do: 'unlink' }} done="Apart again." onDone={onDone} /></> : null}
        {h.cases?.map((k) => <Button key={k.id} title={`${k.number} ${label(k.type)}, ${label(k.status).toLowerCase()}`} kind="quiet" onPress={() => { close(); go(`/staff/cases?id=${k.id}`); }} />)}
      </> : null}
      {b ? <P>{`Business: ${b.name}`}</P> : null}
      {l ? <>
        <P>{`Lead: ${leadName(l)}`}</P>
        {p?.unconfirmed ? <P quiet>Address not confirmed. It was typed in a form. Say nothing about an account until the person signs in.</P> : null}
        <Status s={l.level} />
        {l.why ? <P quiet>{l.why}</P> : null}
        <P quiet>{`${label(l.status)} · ${l.owner ? `owner ${l.owner}` : 'no owner yet'}`}</P>
        {turn?.line ? <P quiet>{turn.line}</P> : null}
        {!l.owner_id && at.channel !== 'lead' && !turn?.locked ? <Tap title="Claim this lead" name="lead_claim" set={{ id: l.id }} done="Yours." kind="primary" onDone={onDone} /> : null}
        <Button title="Open the lead" kind="quiet" onPress={() => { close(); go(`/staff/leads/${l.id}`); }} />
      </> : null}
    </>}</Fold>
  );
}
