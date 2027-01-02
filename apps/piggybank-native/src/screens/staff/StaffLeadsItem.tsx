import { View } from 'react-native';
import { Button, H1, Note, P } from '../../ui/ui';
import { space } from '../../ui/theme';
import { useAuth } from '../../auth';
import { door } from '../../session';
import { label, leadName, when } from '../../staff';
import { staffApi } from './api';
import { Bubble, DoForm, Fold, Page, Section, Status, Tap, useGo } from './kit';
import { PersonOnly } from './PersonOnly';
import { whyOf, type Lead } from './StaffLeads';

interface Detail { lead: Lead; quiet?: boolean; way?: string | null; same?: Lead[]; mail?: string | null; chat?: string | null; notes: Array<{ at: string; body: string; by: string | null }>; signals: Array<{ at: string; kind: string; path: string; label: string }> }

export function StaffLeadsItem({ id }: { id: string }) {
  const go = useGo(), { staff } = useAuth();
  return (
    <Page<Detail | null> load={() => door.read<Detail | null>('staff', 'lead', { id })} topics={['leads']} empty={{ title: 'That lead was not found.' }}>
      {(d, reload) => {
        if (!d) return <Note kind="bad">That lead was not found.</Note>;
        const l = d.lead, form = l.source === 'unfinished_form' && l.status === 'new';
        return (<>
          <H1>{leadName(l)}</H1>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}><Status s={l.status} /><Status s={l.level} /></View>
          {l.why ? <P>{`${whyOf(l)}. Interest ${l.score}, it cools down with time.`}</P> : null}
          {l.source === 'unfinished_form' && !['won', 'lost', 'spam'].includes(l.status) ? <P>They left their contact in a form and did not send it. Reach out once: say who you are, ask if something was unclear, and offer to finish it with them.</P> : null}
          <P quiet>{`${l.why ? '' : `Interest ${l.score} · `}From ${label(l.source)} · ${when(l.created_at)}${l.owner ? ` · owner ${l.owner}` : ' · no owner'}`}</P>
          {d.same?.length ? <Section title="The same person?">
            <P quiet>These leads share a visit, an address or an account with this one. Joining keeps every note and message here.</P>
            {d.same.map((o) => <View key={o.id} style={{ gap: space.s }}><P>{`${leadName(o)} · ${label(o.source)} · ${when(o.created_at)}`}</P><Tap title="Join into this lead" name="lead_merge" set={{ id, other: o.id }} done="Joined." confirm="The other lead goes, and its notes, messages and visits move here. This cannot be undone." onDone={reload} /></View>)}
          </Section> : null}
          <Section title="Contact">
            {d.quiet ? <Tap title={form ? 'Send the finish link' : 'Follow up'} name="lead_follow_up" set={{ id }} done="Sent. It goes once." confirm={form ? 'They get one short email with a link to the form. It is sent once, ever.' : `They get one short message ${d.way === 'telegram' ? 'in Telegram' : 'by email'}, signed with your first name. It is sent once, ever.`} onDone={reload} /> : null}
            {l.email ? <><P>{`Email: ${l.email}`}</P><Fold title="Write an email">{() => <DoForm name="lead_email" send={(p) => staffApi.leadEmail({ id, subject: String(p.subject), body: String(p.body) })} submit="Send email" done="Sent." onDone={reload}
              fields={[{ name: 'subject', label: 'Subject', required: true, max: 200 }, { name: 'body', label: `Message to ${l.email}`, kind: 'long', required: true, min: 2, max: 20000 }]} />}</Fold></>
              : <DoForm name="lead_email_add" set={{ id }} fields={[{ name: 'email', label: 'Their email address', kind: 'email', required: true, max: 254 }]} submit="Add the address" done="Added. You can write to them now." onDone={reload} />}
            {d.mail ? <Button title="Open the emails with this person" kind="quiet" onPress={() => go(`/staff/inbox?open=email:${d.mail}`)} /> : null}
            {l.has_telegram ? <><P>{`Telegram${l.telegram_username ? `: @${l.telegram_username}` : ''}.`}</P>{d.chat ? <Button title="Open the chat to reply" kind="quiet" onPress={() => go(`/staff/inbox?open=telegram:${d.chat}`)} /> : <Button title="Open the inbox to reply" kind="quiet" onPress={() => go('/staff/inbox?channel=telegram&show=all')} />}</> : null}
            {l.message ? <Bubble body={l.message} meta="Their message" /> : null}
            {!l.owner_id ? <Tap title="Claim this lead" name="lead_claim" set={{ id }} done="Yours." onDone={reload} /> : l.owner_id === staff?.staff_id || staff?.role === 'admin' || staff?.role === 'super_admin' ? <Tap title="Release" name="lead_release" set={{ id }} done="Released. Anyone can claim it now." onDone={reload} /> : null}
            <DoForm name="lead_set_status" set={{ id }} fields={[{ name: 'status', label: 'Status', kind: 'select', initial: l.status, options: ['new', 'contacted', 'qualified', 'won', 'lost', 'spam'].map((s) => [s, label(s)] as [string, string]) }]} submit="Set status" done="Saved." reset={false} onDone={reload} />
            <PersonOnly kind="lead" id={id} on={!!l.person_only} onDone={reload} />
          </Section>
          <Section title="Notes">
            <DoForm name="lead_note" set={{ id }} fields={[{ name: 'body', label: 'Note', kind: 'long', required: true, max: 2000 }]} submit="Add note" done="Added." onDone={reload} />
            {d.notes.map((n) => <Bubble key={n.at} out body={n.body} meta={`${n.by ?? 'Team'} · ${when(n.at)}`} />)}
          </Section>
          <Section title="What they did on the site">
            {d.signals.length ? d.signals.map((g) => <P key={g.at + g.kind}>{`${when(g.at)} · ${g.label} · ${g.path}`}</P>) : <P quiet>No visit is linked to this lead.</P>}
          </Section>
        </>);
      }}
    </Page>
  );
}
