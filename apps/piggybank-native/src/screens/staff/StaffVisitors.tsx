import { door } from '../../session';
import { when } from '../../staff';
import { useNav } from '../../nav';
import { Head, Page, Tiles } from './kit';
import { P, Row } from '../../ui/ui';

interface V { live: number; today: number; rows: Array<{ id: string; last_seen_at: string; last_path: string | null; first_path: string | null; referrer: string | null; device: string | null; views: number; live: boolean; lead_id: string | null; bot_clicks: number }> }

export function StaffVisitors() {
  const { push } = useNav();
  return (
    <Page<V> load={() => door.read<V>('staff', 'visitors')} topics={['visitors']}>
      {(v) => (<>
        <Head title="Visitors" purpose="Who is on the site now and what they looked at. No names: a visitor is a random id until they become a lead." />
        <Tiles items={[{ k: 'On the site now', v: v.live }, { k: 'Today', v: v.today }]} />
        {v.rows.length ? v.rows.map((r) => <Row key={r.id} title={`${r.live ? 'Live: ' : ''}${r.id.slice(0, 8)}${r.last_path ? ` on ${r.last_path}` : ''}`}
          detail={[r.first_path && `Landed on ${r.first_path}`, `from ${r.referrer || 'Direct'}`, r.device, `${r.views} ${r.views === 1 ? 'view' : 'views'}`, `${r.bot_clicks} bot ${r.bot_clicks === 1 ? 'click' : 'clicks'}`].filter(Boolean).join(' · ')} trailing={when(r.last_seen_at)} onPress={r.lead_id ? () => push('StaffLeadsItem', { id: r.lead_id }) : undefined} />) : <P quiet>No visits recorded yet.</P>}
      </>)}
    </Page>
  );
}
