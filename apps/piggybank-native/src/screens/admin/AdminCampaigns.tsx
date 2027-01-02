import { useState } from 'react';
import { P } from '../../ui/ui';
import { partOf, when, type FieldDef } from '../../admin-form';
import { GrowthCampaigns } from '../staff/GrowthCampaigns';
import { GreetingWho, type GreetingPlaces } from '../staff/GreetingWho';
import { Tabs } from '../staff/kit';
import { Form, Page, Section, rd } from './kit';

type View = { title: string; options: Array<[string, string]>; value: string; onChange: (v: string) => void };
const VIEWS: Array<[string, string]> = [['campaigns', 'Campaigns'], ['greetings', 'Holiday greetings']];
export function AdminCampaigns({ view }: { view?: string }) {
  const [value, onChange] = useState(partOf(VIEWS, view, 'campaigns'));
  const show: View = { title: 'Show', options: VIEWS, value, onChange };
  return value === 'greetings' ? <Greetings show={show} /> : <GrowthCampaigns admin top={<Tabs name={show.title} value={value} options={show.options} onChange={onChange} />} />;
}

interface G extends GreetingPlaces { off: string | null; waiting: number | null; settings: { enabled: boolean; points: number }; rows: Array<{ code: string; name: string; greeting: string; message: string; solemn: boolean; enabled: boolean; next_on: string | null; last: { people: number; queued: number } | null }> }
function Greetings({ show }: { show: View }) {
  return <Page load={() => rd<G>('growth_greetings', {}, 'staff')} filter={show} blocks={(d, reload) => [
    { id: 'who', node: <><GreetingWho d={d} />
      <Section title="Countries that may get points" hint="Check the promotion rules of a country before you add it. The UK, the EU and Australia have their own rules for crypto. Empty: words only for everybody.">
        <Form fields={[{ key: 'countries', label: 'Two letters each, with commas', init: d.countries }]} name="greeting_save" submit="Save" done="Saved." reset={false} onDone={reload} /></Section></> },
    { id: 'gift', node: <Section title="Holiday greetings" hint="One short email on each holiday, with a small gift of points in the countries you allow. It goes to cardholders who ticked the news box, from 10:00 to 18:00 Toronto time, never late, and not on a day a campaign goes.">
      {d.settings.enabled && d.off ? <P>{`Nothing goes out: ${d.off}.`}</P> : null}{d.waiting !== null ? <P quiet>{`A change to ${d.waiting} points waits for a second Admin.`}</P> : null}
      <P>{d.settings.points ? `The gift: ${d.settings.points} points.` : 'Words only, no gift.'}</P>
      <Form fields={[{ key: 'enabled', label: 'Send a greeting on each holiday', kind: 'check', as: 'b', init: String(d.settings.enabled) }, { key: 'points', label: 'Points', kind: 'digits', as: 'n', min: 0, max: 1000, required: true, init: String(d.settings.points) }]}
        name="greeting_save" submit="Save" done="Saved." reset={false} onDone={reload} /></Section> },
    ...d.rows.map((r) => ({ id: r.code, find: `${r.name} ${r.greeting}`, node: (
      <Section title={r.name} hint={`${r.next_on ? when(r.next_on) : 'No date'}${r.solemn ? ', words only' : ''}. ${!r.enabled ? 'Off.' : r.last ? `Last: ${r.last.queued} of ${r.last.people} people.` : 'Not sent yet.'}`}>
        <Form fields={[{ key: 'greeting', label: 'Greeting (the subject)', required: true, init: r.greeting }, { key: 'message', label: 'Message', kind: 'long', required: true, init: r.message },
          ...(r.next_on ? [{ key: 'next_on', label: 'Next day (7 days either way)', kind: 'date' as const, required: true, init: r.next_on }] : []), { key: 'enabled', label: 'Send this greeting', kind: 'check', as: 'b', init: String(r.enabled) }]}
          name="greeting_save" set={{ code: r.code }} submit="Save" reset={false} onDone={reload} />
      </Section>) }))]} />;
}
