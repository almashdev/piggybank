import Link from 'next/link';
import { Badge, Head, Table, Tabs, Tiles, when } from '@/features/portal/ui';
import { WorldMap, countryName } from '@/features/growth/WorldMap';
import { read } from '@/lib/server/session';

interface V { live: number; today: number; days: number; countries: Array<{ code: string; visitors: number; live: number; telegram: number }>; no_country: number;
  rows: Array<{ id: string; country: string | null; last_seen_at: string; last_path: string | null; first_path: string | null; referrer: string | null; device: string | null; views: number; live: boolean; lead_id: string | null; bot_clicks: number }> }
const DAYS: Array<[string, string]> = [['1', 'Today'], ['7', '7 days'], ['30', '30 days'], ['90', '90 days']];
export default async function Page({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const sp = await searchParams, days = DAYS.some(([d]) => d === sp.days) ? sp.days! : '30';
  const v = await read<V>('staff', 'visitors', { days }), known = v.countries.reduce((n, c) => n + c.visitors, 0);
  return (<>
    <Head title="Visitors" purpose="Who is on the site now, where they are and what they looked at. No names: a visitor is a random id until they become a lead." topics={['visitors']} />
    <Tiles items={[{ k: 'On the site now', v: v.live }, { k: 'Today', v: v.today }, { k: 'Countries', v: v.countries.length }]} />
    <section className="panel"><h2>Where visitors are</h2>
      <Tabs base="/staff/visitors" name="days" value={days} options={DAYS} />
      {v.countries.length ? <><div className="world-grid"><WorldMap countries={v.countries} />
        <Table rows={v.countries} rowKey={(c) => c.code} empty="" cols={[{ label: 'Country', cell: (c) => countryName(c.code) }, { label: 'Visitors', cell: (c) => c.visitors }, { label: 'Now', cell: (c) => c.live || '' }, { label: 'Opened the bot', cell: (c) => c.telegram || '' }]} /></div>
        <p className="hint">{known} {known === 1 ? 'visitor has' : 'visitors have'} a country{v.no_country ? `, ${v.no_country} without one (their network did not say, or the visit is from before countries were stored)` : ''}. Only the country is stored, never the address.</p></>
        : <p className="empty">No countries yet. The map fills as visits come in through Cloudflare, which tells the site the country.{v.no_country ? ` ${v.no_country} visits in this time have none.` : ''}</p>}
    </section>
    <h2>Latest visits</h2>
    <Table rows={v.rows} rowKey={(r) => r.id} empty="No visits recorded yet." cols={[
      { label: 'Visitor', cell: (r) => <>{r.live && <Badge s="active" />} <span className="mono">{r.id.slice(0, 8)}</span></> }, { label: 'Country', cell: (r) => (r.country ? countryName(r.country) : '') },
      { label: 'Last page', cell: (r) => r.last_path }, { label: 'Landed on', cell: (r) => r.first_path }, { label: 'Came from', cell: (r) => r.referrer || 'Direct' },
      { label: 'Device', cell: (r) => r.device }, { label: 'Views', cell: (r) => r.views }, { label: 'Bot clicks', cell: (r) => r.bot_clicks },
      { label: 'Lead', cell: (r) => (r.lead_id ? <Link href={`/staff/leads/${r.lead_id}`}>Open</Link> : '') }, { label: 'Last seen', cell: (r) => when(r.last_seen_at) }
    ]} />
  </>);
}
