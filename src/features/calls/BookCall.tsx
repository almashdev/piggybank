import { AppleRelayNote } from '@almash/kit/forms/relay-note';
import { ActionForm } from '@/components/client';
import { Guard } from '@/features/site/forms';
import { bookCallAction } from '@/server/actions/public';
import type { Slots } from '@/server/calls';
import { BOOK } from './words';
import { CallSlots } from './Slots';

/** The form on the licensing page. Only shown when the team has open hours and a link. */
export function BookCall({ s }: { s: Slots }) {
  if (!s.slots.length) return <p className="lead">{BOOK.full}</p>;
  return (
    <div className="card"><ActionForm action={bookCallAction} submit="Book the call">
      <CallSlots slots={s.slots} />
      <div className="field"><label className="label" htmlFor="call-name">Name</label><input className="input" id="call-name" name="name" autoComplete="name" required maxLength={120} /></div>
      <div className="field"><label className="label" htmlFor="call-email">Email</label><input className="input" id="call-email" name="email" type="email" autoComplete="email" required maxLength={254} /><AppleRelayNote inputId="call-email" className="hint" /></div>
      <div className="field"><label className="label" htmlFor="call-message">What does your business offer? (optional)</label><textarea className="input" id="call-message" name="message" maxLength={2000} /></div>
      <label className="tick"><input type="checkbox" name="consent_marketing" /><span>Also send me PiggyBank news by email. Optional.</span></label>
      <input type="hidden" name="path" value="/licensing" /><Guard />
    </ActionForm></div>
  );
}
