import { Do, Head } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

interface N { push_on: boolean; email_on: boolean; quiet_from: number | null; quiet_to: number | null; tz: string }
const HOURS = Array.from({ length: 24 }, (_, h) => h);
const hour = (h: number) => `${String(h).padStart(2, '0')}:00`;
// Your own alert settings: push on or off, the daily summary email on or off, and quiet hours (Toronto time) when push stays silent.
// Sign-in codes, invitations and security notices are never affected.
export default async function Page() {
  const n = await read<N>('staff', 'notify_prefs');
  return (<>
    <Head title="My notifications" purpose="Choose how alerts reach you." more="Quiet hours silence push alerts; the alert is still in your list. Sign-in codes and security notices always arrive." />
    <Do name="notify_prefs_set" path="/staff/notifications" submit="Save" done="Saved." inline={false}>
      <label className="field"><span>Push alerts</span><select className="input" name="b:push_on" defaultValue={String(n.push_on)}><option value="true">On</option><option value="false">Off</option></select></label>
      <label className="field"><span>Daily summary email</span><select className="input" name="b:email_on" defaultValue={String(n.email_on)}><option value="true">On</option><option value="false">Off</option></select></label>
      <div className="row"><label className="field"><span>Quiet from</span><select className="input" name="quiet_from" defaultValue={n.quiet_from === null ? '' : String(n.quiet_from)}><option value="">No quiet hours</option>{HOURS.map((h) => <option key={h} value={h}>{hour(h)}</option>)}</select></label>
        <label className="field"><span>Quiet until</span><select className="input" name="quiet_to" defaultValue={n.quiet_to === null ? '' : String(n.quiet_to)}><option value="">No quiet hours</option>{HOURS.map((h) => <option key={h} value={h}>{hour(h)}</option>)}</select></label></div>
      <input type="hidden" name="tz" value={n.tz} />
    </Do>
  </>);
}
