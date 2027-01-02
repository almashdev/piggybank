import { Linking, View } from 'react-native';
import { callWhen, OUR_ZONE } from '../../call-times';
import { Button, H1, Note, P } from '../../ui/ui';
import { space } from '../../ui/theme';
import { useAuth } from '../../auth';
import { door } from '../../session';
import { cameFrom } from '../../desk';
import { label, leadName, torontoStamp, when } from '../../staff';
import { staffApi } from './api';
import { Bubble, DoForm, Fold, Page, Section, Status, Tap, useGo } from './kit';
import { History } from './History';
import { Marks, useDesk, type From } from './desk';
import { PersonOnly } from './PersonOnly';
import { leadTurn, whyOf, type Lead } from './StaffLeads';

interface Detail { lead: Lead; quiet?: boolean; way?: string | null; same?: Lead[]; mail?: string | null; chat?: string | null; calls?: Array<{ id: string; at: string; minutes: number; tz: string; status: string; over: boolean; link: string | null }>; notes: Array<{ at: string; body: string; by: string | null }>; signals: Array<{ at: string; kind: string; path: string; label: string }> }

export function StaffLeadsItem({ id, from }: { id: string; from?: From }) {
  const go = useGo(), { staff } = useAuth(), desk = useDesk('lead', id, from);
  return (
    <Page<Detail | null> load={() => door.read<Detail | null>('staff', 'lead', { id })} topics={['leads']} empty={{ title: 'That lead was not found.' }}>
      {(d, reload) => {
        if (!d) return <Note kind="bad">That lead was not found.</Note>;
        const l = d.lead, turn = leadTurn(l, staff?.staff_id ?? '', staff?.role === 'admin' || staff?.role === 'super_admin'), form = l.source === 'unfinished_form' && l.status === 'new';
        return (<>
          <H1>{leadName(l)}</H1>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}><Status s={l.status} /><Status s={l.level} /></View>
          {l.why ? <P>{`${whyOf(l)}. Interest ${l.score}, it cools down with time.`}</P> : null}
          {l.source === 'unfinished_form' && !['won', 'lost', 'spam'].includes(l.status) ? <P>They left their contact in a form and did not send it. Reach out once: say who you are, ask if something was unclear, and offer to finish it with them.</P> : null}
          <P quiet>{`${l.why ? '' : `Interest ${l.score} · `}${cameFrom(l)} · ${when(l.created_at)}${l.owner ? ` · owner ${l.owner}` : ' · no owner'}`}</P>
          {turn.line ? <Note kind="warn">{turn.line}</Note> : null}
          {d.same?.length ? <Section title="The same person?">
            <P quiet>These leads share a visit, an address or an account with this one. Joining keeps every note and message here.</P>
            {d.same.map((o) => <View key={o.id} style={{ gap: space.s }}><P>{`${leadName(o)} · ${cameFrom(o)} · ${when(o.created_at)}`}</P><Tap title="Join into this lead" name="lead_merge" set={{ id, other: o.id }} done="Joined." confirm="The other lead goes, and its notes, messages and visits move here. This cannot be undone." onDone={reload} /></View>)}
          </Section> : null}
          {d.calls?.length ? <Section title={d.calls.length === 1 ? 'Call about the licence' : 'Calls about the licence'}>
            {d.calls.map((c) => c.status === 'planned' && !c.over ? <View key={c.id} style={{ gap: space.s }}>
              <P>{`${callWhen(c.at, OUR_ZONE)}, ${c.minutes} minutes.${callWhen(c.at, c.tz).includes('(') ? ` For them: ${callWhen(c.at, c.tz).split(' (')[0]}.` : ''}`}</P>
              {c.link ? <Button title="Join the call" onPress={() => void Linking.openURL(c.link!)} /> : <P quiet>No link for calls is set. An Admin enters it in Settings, Licensing.</P>}
              <Fold title="Move or cancel it">{() => <><DoForm name="licence_call" send={staffApi.call} set={{ id: c.id }} fields={[{ name: 'at', label: 'New day and time (Toronto time)', kind: 'datetime', required: true, initial: torontoStamp(c.at) }]} submit="Move the call" done="Moved. They are told by email." reset={false} onDone={reload} />
                <DoForm name="licence_call" send={staffApi.call} set={{ id: c.id, cancel: true }} submit="Cancel the call" done="Cancelled. They are told by email." confirm="They are told by email." kind="quiet" onDone={reload} /></>}</Fold>
            </View> : <P key={c.id} quiet>{`${callWhen(c.at, OUR_ZONE)}: ${c.status === 'cancelled' ? 'cancelled' : 'over'}.`}</P>)}
          </Section> : null}
          <Section title="Contact">
            {d.quiet ? <Tap title={form ? 'Send the finish link' : 'Follow up'} name="lead_follow_up" set={{ id }} done="Sent. It goes once." confirm={form ? 'They get one short email with a link to the form. It is sent once, ever.' : `They get one short message ${d.way === 'telegram' ? 'in Telegram' : 'by email'}, signed with your first name. It is sent once, ever.`} onDone={reload} /> : null}
            {l.email ? <><P>{`Email: ${l.email}`}</P><Fold title="Write an email">{() => <DoForm name="lead_email" send={(p) => staffApi.leadEmail({ id, subject: String(p.subject), body: String(p.body) })} submit="Send email" done="Sent." onDone={reload}
              fields={[{ name: 'subject', label: 'Subject', required: true, max: 200 }, { name: 'body', label: `Message to ${l.email}`, kind: 'long', required: true, min: 2, max: 20000 }]} />}</Fold></>
              : <DoForm name="lead_email_add" set={{ id }} fields={[{ name: 'email', label: 'Their email address', kind: 'email', required: true, max: 254 }]} submit="Add the address" done="Added. You can write to them now." onDone={reload} />}
            {d.mail ? <Button title="Open the emails with this person" kind="quiet" onPress={() => go(`/staff/inbox?open=email:${d.mail}`)} /> : null}
            {l.has_telegram ? <><P>{`Telegram${l.telegram_username ? `: @${l.telegram_username}` : ''}.`}</P>{d.chat ? <Button title="Open the chat to reply" kind="quiet" onPress={() => go(`/staff/inbox?open=telegram:${d.chat}`)} /> : <Button title="Open the inbox to reply" kind="quiet" onPress={() => go('/staff/inbox?channel=telegram&show=all')} />}</> : null}
            {l.message ? <Bubble body={l.message} meta="Their message" /> : null}
            {desk.person?.waits || desk.person?.done ? <Marks p={desk.person} at={desk.at} seen={l.last_in_at} onDone={desk.reload} /> : null}
            <Fold title="Messages and history">{() => <History of={{ lead: id }} />}</Fold>
            {!l.owner_id ? turn.locked ? null : <Tap title="Claim this lead" name="lead_claim" set={{ id }} done="Yours." onDone={reload} /> : l.owner_id === staff?.staff_id || staff?.role === 'admin' || staff?.role === 'super_admin' ? <Tap title="Release" name="lead_release" set={{ id }} done="Released. It goes out to the team again." onDone={reload} /> : null}
            <DoForm name="lead_set_status" set={{ id }} fields={[{ name: 'status', label: 'Status', kind: 'select', initial: l.status, options: ['new', 'contacted', 'qualified', 'won', 'lost', 'spam'].map((s) => [s, label(s)] as [string, string]) }]} submit="Set status" done="Saved." reset={false} onDone={reload} />
            <PersonOnly kind="lead" id={id} on={!!l.person_only} onDone={reload} />
          </Section>
          <Section title="Notes">
            <DoForm name="lead_note" set={{ id }} fields={[{ name: 'body', label: 'Note', kind: 'long', required: true, max: 2000 }]} submit="Add note" done="Added." onDone={reload} />
            {d.notes.map((n) => <Bubble key={n.at} out body={n.body} meta={`${n.by ?? 'The site'} · ${when(n.at)}`} />)}
          </Section>
          <Section title="What they did on the site">
            {d.signals.length ? d.signals.map((g) => <P key={g.at + g.kind}>{`${when(g.at)} · ${g.label} · ${g.path}`}</P>) : <P quiet>No visit is linked to this lead.</P>}
          </Section>
        </>);
      }}
    </Page>
  );
}
