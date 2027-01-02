import { Do, Head } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

interface N { push_on: boolean; email_on: boolean; digest_morning: boolean; digest_evening: boolean; digest_weekly: boolean; quiet_from: number | null; quiet_to: number | null; tz: string }
const SUMMARY: Array<['digest_morning' | 'digest_evening' | 'digest_weekly', string, string]> = [['digest_morning', 'Morning summary', 'What waits for you, each line opens it.'], ['digest_evening', 'Evening summary', 'What is still open, and the numbers of the day.'], ['digest_weekly', 'Weekly summary', 'The numbers of the week. On Sunday evening, in place of the evening one.']];
const HOURS = Array.from({ length: 24 }, (_, h) => h);
const hour = (h: number) => `${String(h).padStart(2, '0')}:00`;
// Your own alert settings: push on or off, emails on or off, each summary of your role on or off, and quiet hours (Toronto time) when push stays silent.
// Sign-in codes, invitations and security notices are never affected.
export default async function Page() {
  const n = await read<N>('staff', 'notify_prefs');
  return (<>
    <Head title="My notifications" purpose="Choose how alerts reach you." more="Quiet hours silence push alerts; the alert is still in your list. Sign-in codes and security notices always arrive. A summary comes only when there is something to say." />
    <Do name="notify_prefs_set" path="/staff/notifications" submit="Save" done="Saved." inline={false}>
      <label className="field"><span>Push alerts</span><select className="input" name="b:push_on" defaultValue={String(n.push_on)}><option value="true">On</option><option value="false">Off</option></select></label>
      <label className="field"><span>Emails about alerts and summaries</span><select className="input" name="b:email_on" defaultValue={String(n.email_on)}><option value="true">On</option><option value="false">Off</option></select></label>
      {SUMMARY.map(([k, l, d]) => <label className="field" key={k}><span>{l}</span><select className="input" name={`b:${k}`} defaultValue={String(n[k])}><option value="true">On</option><option value="false">Off</option></select><span className="hint">{d}</span></label>)}
      <div className="row"><label className="field"><span>Quiet from</span><select className="input" name="quiet_from" defaultValue={n.quiet_from === null ? '' : String(n.quiet_from)}><option value="">No quiet hours</option>{HOURS.map((h) => <option key={h} value={h}>{hour(h)}</option>)}</select></label>
        <label className="field"><span>Quiet until</span><select className="input" name="quiet_to" defaultValue={n.quiet_to === null ? '' : String(n.quiet_to)}><option value="">No quiet hours</option>{HOURS.map((h) => <option key={h} value={h}>{hour(h)}</option>)}</select></label></div>
      <input type="hidden" name="tz" value={n.tz} />
    </Do>
  </>);
}
