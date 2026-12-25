import { Alert } from 'react-native';
import { H1, Row, Screen, H2 } from '@almash/kit/native-app/ui';
import { useAuth } from '../../auth';
import { useNav } from '../../nav';

// Every team page the site's side menu lists, in the same order, and the sign-out.
const MENU: Array<[string, string, string]> = [
  ['StaffUnanswered', 'Unanswered', 'Chats, messages and leads that wait for a person'], ['StaffLiveNow', 'Live now', 'Who is on the site and which chats are open'],
  ['StaffCardholders', 'Cardholders', 'Accounts, support messages and the card side'], ['StaffDataChecks', 'Data checks', 'Details to check or fix, and reminders'], ['StaffCases', 'Cases', 'Account actions and support cases'], ['StaffDisputes', 'Disputes', 'Card disputes and their evidence'],
  ['StaffShipments', 'Physical cards', 'Where each physical card order is'], ['StaffReviews', 'Reviews', 'Publish or hide cardholder reviews'], ['StaffVisitors', 'Visitors', 'Who is on the site and what they looked at'],
  ['StaffTodos', 'To do', 'Things that need a person'], ['StaffAgents', 'Agents', 'Ask the agent of your role and see what it did'], ['StaffAlerts', 'Alerts', 'What the site noticed'], ['StaffActivity', 'Activity', 'What happened, and who did it'], ['StaffSearch', 'Search', 'Find a lead, cardholder, request or chat'],
  ['StaffSocial', 'Social', 'Posts, approvals, channels and results'], ['StaffAcademy', 'Academy', 'Short lessons and quizzes for your role'], ['StaffGuide', 'Guide', 'How to use the portal'], ['StaffAgreement', 'Staff agreement', 'Read and sign'],
  ['StaffNotifications', 'My notifications', 'Push, daily email and quiet hours'], ['StaffBug', 'Report a bug', 'Something broken or confusing'], ['StaffBugReports', 'My bug reports', 'What you sent and whether it is fixed']
];

export function More() {
  const { push } = useNav();
  const { staff, signOutStaff } = useAuth();
  return (
    <Screen>
      <H1>More</H1>
      {staff ? <H2>{`${staff.name} · ${staff.role.replace('_', ' ')}`}</H2> : null}
      {MENU.map(([name, title, detail]) => <Row key={name} title={title} detail={detail} onPress={() => push(name)} />)}
      <Row title="Sign out" detail="End your team session on this phone" onPress={() => Alert.alert('Sign out', 'End your team session on this phone?', [{ text: 'Cancel', style: 'cancel' }, { text: 'Sign out', style: 'destructive', onPress: () => { void signOutStaff(); } }])} />
    </Screen>
  );
}
