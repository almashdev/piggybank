import { Do, Head } from '@/features/portal/ui';
import { AlertList } from '@almash/kit/alerts/list';
import '@almash/kit/alerts/alert-list.css';
import { read, requireStaff } from '@/lib/server/session';
import { PushToggle } from '@/components/push';
import { vapidPublicKey } from '@/integrations/push';
import { publicSettings } from '@/server/public';

interface A { id: string; code: string; tier: string; title: string; body: string | null; url: string; created_at: string; seen: boolean }
export default async function Page() {
  const [s, rows, pub] = await Promise.all([requireStaff('/staff/alerts'), read<A[]>('staff', 'alerts'), publicSettings()]);
  const pushKey = pub.push_on ? vapidPublicKey() : '';
  return (<>
    <Head title="Alerts" purpose="What the site noticed: hot leads, waiting chats, failed jobs. Newest first." topics={['alerts']}>
      <Do name="alerts_seen" path="/staff/alerts" submit="Mark all as seen" />
      {pushKey && <><p className="hint">Get a notice in this browser when a visitor waits in the chat or a cardholder writes to support.</p><PushToggle publicKey={pushKey} as="staff" who={s.staff_id} /></>}</Head>
    <AlertList items={rows} empty="No alerts." />
  </>);
}
