import { useState } from 'react';
import { P } from '../../ui/ui';
import { when, type FieldDef } from '../../admin-form';
import { Act, Form, Page, Section, Status, rd } from './kit';

interface C { id: string; name: string; subject: string; heading: string; body: string; button_label: string | null; button_path: string | null; audience: string; promo_code: string | null; status: string; created_at: string; started_at: string | null; finished_at: string | null; queued: number }
interface D { audience: { all: number; cardholders: number }; campaigns: C[] }
const fields = (c?: C): FieldDef[] => [
  { key: 'name', label: 'Name (only the team sees it)', required: true, init: c?.name }, { key: 'subject', label: 'Subject line', required: true, init: c?.subject },
  { key: 'heading', label: 'Heading', required: true, init: c?.heading }, { key: 'body', label: 'Text (an empty line starts a new paragraph)', kind: 'long', required: true, init: c?.body },
  { key: 'button_label', label: 'Button text (optional)', init: c?.button_label ?? '' }, { key: 'button_path', label: 'Button page, like /fees (optional)', init: c?.button_path ?? '' }, { key: 'promo_code', label: 'Promo code to show (optional)', init: c?.promo_code ?? '' },
  { key: 'audience', label: 'Who gets it', kind: 'select', options: [['all', 'Everyone who agreed to news'], ['cardholders', 'Only those with an account']], init: c?.audience ?? 'all' }];
type View = { title: string; options: Array<[string, string]>; value: string; onChange: (v: string) => void };
export function AdminCampaigns() {
  const [value, onChange] = useState('campaigns');
  const show: View = { title: 'Show', options: [['campaigns', 'Campaigns'], ['greetings', 'Holiday greetings']], value, onChange };
  return value === 'greetings' ? <Greetings show={show} /> : <Campaigns show={show} />;
}

interface G { off: string | null; waiting: number | null; settings: { enabled: boolean; points: number }; rows: Array<{ code: string; name: string; greeting: string; message: string; solemn: boolean; enabled: boolean; next_on: string | null; last: { people: number; queued: number } | null }> }
function Greetings({ show }: { show: View }) {
  return <Page load={() => rd<G>('growth_greetings', {}, 'staff')} filter={show} blocks={(d, reload) => [
    { id: 'gift', node: <Section title="Holiday greetings" hint="One short email on each holiday to cardholders who ticked the news box, with a small gift of points.">
      {d.settings.enabled && d.off ? <P>{`Nothing goes out: ${d.off}.`}</P> : null}{d.waiting !== null ? <P quiet>{`A change to ${d.waiting} points waits for a second Admin.`}</P> : null}
      <Form fields={[{ key: 'enabled', label: 'Send a greeting on each holiday', kind: 'check', as: 'b', init: String(d.settings.enabled) }, { key: 'points', label: 'Points', kind: 'digits', as: 'n', min: 0, max: 1000, required: true, init: String(d.settings.points) }]}
        name="greeting_save" submit="Save" done="Saved. A change of the points waits for a second Admin." reset={false} onDone={reload} /></Section> },
    ...d.rows.map((r) => ({ id: r.code, find: `${r.name} ${r.greeting}`, node: (
      <Section title={r.name} hint={`${r.next_on ? when(r.next_on) : 'No date'}${r.solemn ? ', words only' : ''}. ${r.last ? `Last: ${r.last.queued} of ${r.last.people} people.` : 'Not sent yet.'}`}>
        <Form fields={[{ key: 'greeting', label: 'Greeting (the subject)', required: true, init: r.greeting }, { key: 'message', label: 'Message', kind: 'long', required: true, init: r.message },
          ...(r.next_on ? [{ key: 'next_on', label: 'Next day (7 days either way)', kind: 'date' as const, required: true, init: r.next_on }] : []), { key: 'enabled', label: 'Send this greeting', kind: 'check', as: 'b', init: String(r.enabled) }]}
          name="greeting_save" set={{ code: r.code }} submit="Save" reset={false} onDone={reload} />
      </Section>) }))]} />;
}

function Campaigns({ show }: { show: View }) {
  return <Page load={() => rd<D>('campaigns')} filter={show} empty={{ title: 'No campaigns yet' }}
    create={{ title: 'New campaign', render: (close) => <Form fields={fields()} name="campaign_save" submit="Save draft" done="Draft saved." onDone={close} /> }}
    blocks={(d, reload) => [
      { id: 'intro', node: <Section title="Campaigns" hint="News by email to people who ticked the news box on a form. Anyone who unsubscribed, bounced or complained is left out, each address gets a campaign once, and every email carries an unsubscribe link. The daily ceiling is in Settings, Usage.">
        <P>{`Who can be reached today: ${d.audience.all} people agreed to news, ${d.audience.cardholders} of them have an account.`}</P></Section> },
      ...d.campaigns.map((c) => ({ id: c.id, find: `${c.name} ${c.subject}`, node: (
        <Section title={c.name}>
          <Status s={c.status} />
          {c.status === 'draft' ? <>
            <Form fields={fields(c)} name="campaign_save" set={{ id: c.id }} submit="Save draft" done="Draft saved." reset={false} onDone={reload} />
            <Act kind="primary" title={`Send to ${c.audience === 'cardholders' ? d.audience.cardholders : d.audience.all} people`} name="campaign_set" p={{ id: c.id, to: 'sending' }} done="Sending started." confirm="Send this campaign now? It cannot be called back." onDone={reload} />
            <Act title="Discard" name="campaign_set" p={{ id: c.id, to: 'cancelled' }} confirm="Discard this draft?" onDone={reload} />
          </> : <>
            <P>{c.subject}</P><P quiet>{c.heading}</P><P quiet>{c.body}</P>
            <P quiet>{`${c.queued} emails queued, started ${when(c.started_at) || 'not yet'}${c.finished_at ? `, finished ${when(c.finished_at)}` : ''}`}</P>
            {c.status === 'sending' ? <Act title="Stop sending" name="campaign_set" p={{ id: c.id, to: 'cancelled' }} done="Stopped." confirm="Stop sending this campaign?" onDone={reload} /> : null}</>}
        </Section>) }))]} />;
}
