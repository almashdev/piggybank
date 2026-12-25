import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { BugReport } from '@almash/kit/native-app/BugReport';
import { H1, P, Screen } from '../../ui/ui';
import { useNav } from '../../nav';
import { sendBug, uploads } from '../../uploads';

// Report a bug: the website's form. Up to six pictures from one pick go out behind the person, so the report can be sent at once.
export function StaffBug({ page }: { page?: string }) {
  const { push } = useNav();
  const at = /^\/[\w./-]{1,120}$/.test(page ?? '') ? page! : '/app';
  return (
    <Screen>
      <H1>Report a bug</H1>
      <P quiet>{at === '/app' ? 'Say what went wrong and add pictures of it. An admin gets it at once.' : `About the page ${at}. An admin gets it at once.`}</P>
      <BugReport portal="staff" page={at} send={sendBug} uploads={uploads} onMine={() => push('StaffBugReports')} mineHref="/staff/bug-reports"
        context={{ app: Constants.expoConfig?.version ?? '', system: `${Platform.OS} ${String(Platform.Version ?? '')}`.trim() }} />
    </Screen>
  );
}
