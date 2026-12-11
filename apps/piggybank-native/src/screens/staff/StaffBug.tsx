import { H1, P, Screen } from '@almash/kit/native-app/ui';
import { DoForm } from './kit';

// Report a bug: say what you did and what happened. An admin gets it at once.
export function StaffBug() {
  return (
    <Screen>
      <H1>Report a bug</H1>
      <P quiet>Something broken or confusing? Say what you did and what happened. An admin gets it at once.</P>
      <DoForm name="bug_report" submit="Send report" done="Thanks. An admin has it."
        fields={[{ name: 'path', label: 'Page address (optional)', max: 300 }, { name: 'what', label: 'What happened', kind: 'long', required: true, min: 3, max: 2000 }]} />
    </Screen>
  );
}
