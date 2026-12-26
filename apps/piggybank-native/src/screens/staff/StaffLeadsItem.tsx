import { View } from 'react-native';
import { Button, H1, Note, P } from '../../ui/ui';
import { space } from '../../ui/theme';
import { door } from '../../session';
import { leadName, when } from '../../staff';
import { Bubble, DoForm, Page, Section, Status, Tap, useGo } from './kit';
import { PersonOnly } from './PersonOnly';
import type { Lead } from './StaffLeads';

interface Detail { lead: Lead; notes: Array<{ at: string; body: string; by: string | null }>; signals: Array<{ at: string; kind: string; path: string; label: string }> }

export function StaffLeadsItem({ id }: { id: string }) {
  const go = useGo();
  return (
    <Page<Detail | null> load={() => door.read<Detail | null>('staff', 'lead', { id })} topics={['leads']} empty={{ title: 'That lead was not found.' }}>
      {(d, reload) => {
        if (!d) return <Note kind="bad">That lead was not found.</Note>;
        const l = d.lead;
        return (<>
          <H1>{leadName(l)}</H1>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}><Status s={l.status} /><Status s={l.level} /></View>
          <P quiet>{`Score ${l.score} · from ${l.source} · ${when(l.created_at)}${l.owner ? ` · owner ${l.owner}` : ' · no owner'}`}</P>
          <Section title="Contact">
            {l.email ? <P>Email: {l.email}</P> : null}
            {l.has_telegram ? <><P>{`Telegram${l.telegram_username ? `: @${l.telegram_username}` : ''}. Open the inbox to reply.`}</P><Button title="Open the inbox" kind="quiet" onPress={() => go('/staff/inbox')} /></> : null}
            {l.message ? <Bubble body={l.message} meta="Their message" /> : null}
            {!l.owner_id ? <Tap title="Claim this lead" name="lead_claim" set={{ id }} done="Yours." onDone={reload} /> : <Tap title="Release" name="lead_release" set={{ id }} done="Released." onDone={reload} />}
            <DoForm name="lead_set_status" set={{ id }} fields={[{ name: 'status', label: 'Status', kind: 'select', initial: l.status, options: ['new', 'contacted', 'qualified', 'won', 'lost', 'spam'].map((s) => [s, s] as [string, string]) }]} submit="Set status" done="Saved." reset={false} onDone={reload} />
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
