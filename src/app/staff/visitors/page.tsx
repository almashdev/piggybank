import '@almash/kit/live-map/live-map.css';
import { WORLD } from '@almash/kit/live-map';
import { LiveMap } from '@almash/kit/live-map/LiveMap';
import { DataList } from '@/features/portal/DataList';
import { visitors, type Visit } from '@/features/portal/lists';
import type { Params } from '@/features/portal/list-query';
import { Head, Table, Tabs } from '@/features/portal/ui';
import { countryName } from '@/features/growth/country';
import { read, requireStaff } from '@/lib/server/session';
import { settled } from '@/lib/settle';
import { liveMap } from '@/server/live-map';

interface V { days: number; countries: Array<{ code: string; visitors: number; live: number; telegram: number }>; no_country: number;
  rows: Visit[] }
const DAYS: Array<[string, string]> = [['1', 'Today'], ['7', '7 days'], ['30', '30 days'], ['90', '90 days']];
export default async function Page({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams, days = DAYS.some(([d]) => d === sp.days) ? String(sp.days) : '30';
  const me = await requireStaff('/staff/visitors');
  const [v, map] = await Promise.all([read<V>('staff', 'visitors', { days }), settled(liveMap.read({ id: me.staff_id, role: me.role, aal: me.aal }), 'live map')]), known = v.countries.reduce((n, c) => n + c.visitors, 0);
  return (<>
    <Head title="Visitors" purpose="Who is on the site now, where they are and what they looked at." more="No names: a visitor is a random id until they become a lead." topics={['visitors']} />
    <LiveMap endpoint="/api/staff/live-map" initial={map.value} home={WORLD} homeCountry="" words={{ order: 'New customer', leads: 'Leads and new customers' }} />
    <section className="panel"><h2>Countries</h2>
      <Tabs base="/staff/visitors" name="days" value={days} options={DAYS} />
      {v.countries.length ? <><Table rows={v.countries} rowKey={(c) => c.code} empty="" cols={[{ label: 'Country', cell: (c) => countryName(c.code) }, { label: 'Visitors', cell: (c) => c.visitors }, { label: 'Now', cell: (c) => c.live || '' }, { label: 'Opened the bot', cell: (c) => c.telegram || '' }]} />
        <p className="hint">{known} {known === 1 ? 'visitor has' : 'visitors have'} a country{v.no_country ? `, ${v.no_country} without one (their network did not say, or the visit is from before countries were stored)` : ''}. The address itself is never stored.</p></>
        : <p className="empty">No countries yet. The list fills as visits come in through Cloudflare, which tells the site the country.{v.no_country ? ` ${v.no_country} visits in this time have none.` : ''}</p>}
    </section>
    <h2>Latest visits</h2>
    <DataList def={visitors} rows={v.rows} base="/staff/visitors" sp={sp} tab={['days']} empty="No visits recorded yet." />
  </>);
}
