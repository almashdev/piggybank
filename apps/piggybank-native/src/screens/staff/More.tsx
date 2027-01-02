import { View } from 'react-native';
import { Button, H1, Row, Screen, H2 } from '../../ui/ui';
import { space } from '../../ui/theme';
import { useAuth } from '../../auth';
import { mayOpen, roleWords } from '../../growthRole';
import { useNav } from '../../nav';

// Every team page the site's side menu lists, in the same order, and the sign-out.
// The growth desk shows for Growth, for Support with Growth, and for Admins.
const MENU: Array<[string, string, string]> = [
  ['StaffGrowth', 'Growth desk', 'Links, holiday emails and where sign-ups come from'], ['StaffLiveNow', 'Live now', 'Who is on the site and which chats are open'],
  ['StaffTownhall', 'Townhall', 'The team call: agenda, link and notes'], ['StaffCardholders', 'Cardholders', 'Accounts, support messages and the card side'], ['StaffDocuments', 'PDFs to sign', 'Upload a PDF, place the fields, send it to sign'], ['StaffDataChecks', 'Data checks', 'Details to check or fix, and reminders'], ['StaffCases', 'Cases', 'Account actions and support cases'], ['StaffDisputes', 'Disputes', 'Card disputes and their evidence'],
  ['StaffShipments', 'Physical cards', 'Where each physical card order is'], ['StaffReviews', 'Reviews', 'Publish or hide cardholder reviews'], ['StaffVisitors', 'Visitors', 'Who is on the site and what they looked at'],
  ['StaffTodos', 'To do', 'Things that need a person'], ['StaffAgents', 'Agents', 'Ask the agent of your role and see what it did'], ['StaffAlerts', 'Alerts', 'What the site noticed'], ['StaffActivity', 'Activity', 'What happened, and who did it'], ['StaffSearch', 'Search', 'Find a lead, cardholder, request or chat'],
  ['StaffSocial', 'Social', 'Posts, approvals, channels and results'], ['StaffAcademy', 'Academy', 'Short lessons and quizzes for your role'], ['StaffGuide', 'Guide', 'How to use the portal'], ['StaffAgreement', 'Staff agreement', 'Read and sign'],
  ['StaffNotifications', 'My notifications', 'Push, the summaries and quiet hours'], ['StaffPasskeys', 'My passkeys', 'See them, and remove one'], ['StaffBug', 'Report a bug', 'Something broken or confusing'], ['StaffBugReports', 'Bug reports', 'What was sent and where it stands']
];

export function More() {
  const { push } = useNav();
  const { staff, signOutStaff } = useAuth();
  return (
    <Screen>
      <H1>More</H1>
      {staff ? <H2>{`${staff.name} · ${roleWords(staff)}`}</H2> : null}
      {MENU.filter(([name]) => mayOpen(staff ?? undefined, name)).map(([name, title, detail]) => <Row key={name} title={title} detail={detail} onPress={() => push(name)} />)}
      <View style={{ paddingTop: space.l }}><Button title="Sign out" kind="quiet" confirm={{ title: 'Sign out?', body: 'This ends your team session on this phone.', yes: 'Sign out' }} onPress={signOutStaff} /></View>
    </Screen>
  );
}
