import { useState } from 'react';
import { countryName } from '../../countries';
import { door } from '../../session';
import { when } from '../../staff';
import { useNav } from '../../nav';
import { dotsOf, MAP_H, MAP_W, type LiveMapData } from '../../live-dots';
import { tapTarget } from '../../pushTap';
import { siteBase } from './api';
import { Head, Page, Section, Tabs } from './kit';
import { LiveMap } from '@almash/kit/native-app/LiveMap';
import { P, Row } from '../../ui/ui';

interface V { map: LiveMapData | null; days: number; countries?: Array<{ code: string; visitors: number; live: number; telegram: number }>; no_country?: number; rows: Array<{ id: string; country?: string | null; last_seen_at: string; last_path: string | null; first_path: string | null; referrer: string | null; device: string | null; views: number; live: boolean; lead_id: string | null; bot_clicks: number }> }
const DAYS: Array<[string, string]> = [['1', 'Today'], ['7', '7 days'], ['30', '30 days'], ['90', '90 days']], ONLY: Array<[string, string]> = [['', 'All'], ['now', 'Right now'], ['yes', 'Became a lead'], ['no', 'Not yet']];
const shown = (rows: V['rows'], only: string) => rows.filter((r) => (only === 'now' ? r.live : only ? (only === 'yes') === !!r.lead_id : true));
const many = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
/** The map asks again by itself: who is here now every few seconds, the whole map now and then. */
const askMap = async (query: string) => {
  const r = await door.read<unknown>('staff', 'live_map', query === '?now=1' ? { part: 'now' } : {});
  return r.ok ? { status: 200, body: r.data } : { status: r.code === 'auth' ? 401 : r.code === 'not_found' ? 403 : 503, body: { error: r.error } };
};
const WORLD: [number, number, number, number] = [-165, -52, 175, 72];

export function StaffVisitors() {
  const { push } = useNav();
  const [days, setDays] = useState('30'), [only, setOnly] = useState('');
  const load = async () => {
    const [v, map] = await Promise.all([door.read<Omit<V, 'map'>>('staff', 'visitors', { days }), door.read<LiveMapData>('staff', 'live_map')]);
    return v.ok ? { ...v, data: { ...v.data, map: map.ok ? map.data : null } } : v;
  };
  return (
    <Page<V> load={load} topics={['visitors']} deps={[days]}>
      {(v) => (<>
        <Head title="Visitors" purpose="Who is on the site now, where they are and what they looked at. No names: a visitor is a random id until they become a lead." />
        <LiveMap site={siteBase} data={v.map} ask={askMap} home={WORLD} area="World" words={{ lead: 'Lead', order: 'New customer' }} onOpen={(href) => { const t = tapTarget(href); if (t) push(t.name, t.params); }}
          b={{ t: 'map', w: MAP_W, h: MAP_H, alt: `${v.map?.live_now ?? 0} on the site now, ${v.map?.today ?? 0} today`, dots: dotsOf(v.map?.pins ?? []), caption: 'The last 24 hours. Red dots have someone on the site now. Tap a dot for its numbers.' }} />
        <Section title="Countries">
          <Tabs name="Days" value={days} options={DAYS} onChange={setDays} />
          {v.countries?.length ? v.countries.map((c) => <Row key={c.code} title={countryName(c.code)} detail={[c.live && `${c.live} now`, c.telegram && `${c.telegram} opened the bot`].filter(Boolean).join(' · ') || undefined} trailing={many(c.visitors, 'visitor')} />)
            : <P quiet>No countries yet. The list fills as visits come in.</P>}
          {v.no_country ? <P quiet>{`${many(v.no_country, 'visitor')} without a country: their network did not say. The address itself is never stored.`}</P> : null}
        </Section>
        <Section title="Latest visits">
          <Tabs name="Visits" value={only} options={ONLY} onChange={setOnly} />
        {shown(v.rows, only).length ? shown(v.rows, only).map((r) => <Row key={r.id} title={`${r.live ? 'Live: ' : ''}${r.id.slice(0, 8)}${r.last_path ? ` on ${r.last_path}` : ''}`}
          detail={[r.country && countryName(r.country), r.first_path && `Landed on ${r.first_path}`, `from ${r.referrer || 'Direct'}`, r.device, `${r.views} ${r.views === 1 ? 'view' : 'views'}`, `${r.bot_clicks} bot ${r.bot_clicks === 1 ? 'click' : 'clicks'}`].filter(Boolean).join(' · ')} trailing={when(r.last_seen_at)} onPress={r.lead_id ? () => push('StaffLeadsItem', { id: r.lead_id }) : undefined} />) : <P quiet>{only ? 'No visit matches.' : 'No visits recorded yet.'}</P>}
        </Section>
      </>)}
    </Page>
  );
}
