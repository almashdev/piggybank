import { P } from '../../ui/ui';
import { Section } from './kit';

export interface GreetingPlaces { settings: { points: number }; who: Array<{ label: string; n: number }>; countries: string; places: string | null }
/** Who gets points and who gets words only, with today's numbers (REQ-088). The same words as the site's src/features/growth/greetings.tsx. */
export const GreetingWho = ({ d }: { d: GreetingPlaces }) => (
  <Section title="Who gets what today" hint="We know a country from the card we sent and the sign-ins of the last 90 days. When one of them is not known or not on the list, the person gets words only. A day of remembrance never has points.">
    <P>{`Everybody who agreed to news gets the greeting in words. ${d.settings.points ? (d.places ? `Points go only to people we know to be in ${d.places}. Everybody else gets an email that does not name points.` : 'No country is on the list, so nobody gets points.') : 'The gift is 0 points, so nobody gets points.'}`}</P>
    {d.who.map((r) => <P key={r.label}>{`${r.label}: ${r.n}`}</P>)}
  </Section>
);
