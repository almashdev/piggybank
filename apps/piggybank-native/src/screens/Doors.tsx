import { Button, P, Row, Screen } from '../ui/ui';
import { useAuth } from '../auth';
import { useNav } from '../nav';

// The doors for people who work with PiggyBank, kept off the first screen: cardholders and visitors never need them.
export function Doors() {
  const { staff, askSignIn, go } = useAuth();
  const nav = useNav();
  return (
    <Screen>
      <P quiet>For investors, referral partners and the PiggyBank team. Cardholders sign in under My card.</P>
      <Row title="Investor portal" detail="Your documents and what each release added" onPress={() => go({ k: 'go', portal: 'investor', tab: 'home' })} />
      <Row title="Partner page" detail="Your clicks, orders and commission, with your private link" onPress={() => nav.push('PartnerDoor')} />
      {staff ? <Button title="Open Team" onPress={() => go({ k: 'go', portal: 'team', tab: 'today' })} /> : <Row title="Team sign-in" detail="For PiggyBank staff" onPress={() => askSignIn('staff')} />}
    </Screen>
  );
}
