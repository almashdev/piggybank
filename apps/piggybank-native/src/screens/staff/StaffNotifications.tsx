import { H1, P } from '../../ui/ui';
import { door } from '../../session';
import { hour } from '../../staff';
import { DoForm, Page } from './kit';

interface N { push_on: boolean; email_on: boolean; quiet_from: number | null; quiet_to: number | null; tz: string }
const ON: Array<[string, string]> = [['true', 'On'], ['false', 'Off']];
const HOURS: Array<[string, string]> = [['', 'No quiet hours'], ...Array.from({ length: 24 }, (_, h) => [String(h), hour(h)] as [string, string])];

// Your own alert settings: push on or off, the daily summary email, and quiet hours (Toronto time) when push stays silent.
// Sign-in codes, invitations and security notices are never affected.
export function StaffNotifications() {
  return (
    <Page<N> load={() => door.read<N>('staff', 'notify_prefs')}>
      {(n, reload) => (<>
        <H1>My notifications</H1>
        <P quiet>Choose how alerts reach you. Quiet hours silence push alerts; the alert is still in your list. Sign-in codes and security notices always arrive.</P>
        <DoForm name="notify_prefs_set" set={{ tz: n.tz }} submit="Save" done="Saved." reset={false} onDone={reload}
          fields={[{ name: 'push_on', label: 'Push alerts', kind: 'bool', options: ON, initial: String(n.push_on) }, { name: 'email_on', label: 'Daily summary email', kind: 'bool', options: ON, initial: String(n.email_on) },
            { name: 'quiet_from', label: 'Quiet from', kind: 'select', initial: n.quiet_from === null ? '' : String(n.quiet_from), options: HOURS },
            { name: 'quiet_to', label: 'Quiet until', kind: 'select', initial: n.quiet_to === null ? '' : String(n.quiet_to), options: HOURS }]} />
      </>)}
    </Page>
  );
}
