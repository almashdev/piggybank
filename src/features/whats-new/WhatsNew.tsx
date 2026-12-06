import { pickRelease } from '@almash/kit/src/whatsnew/notes.ts';
import { WhatsNew as Popup } from '@almash/kit/src/whatsnew/WhatsNew.tsx';
import { read } from '@/lib/server/session';
import { markReleaseSeen } from '@/server/actions/whats-new';
import { STAFF_NOTES } from './notes';

/** The "What's new" link in the staff menu; the pop-up opens by itself once after a release this person has not seen. */
export async function WhatsNew() {
  const r = await read<{ seen: string[] }>('staff', 'release_seen').catch(() => null);
  const pick = r ? pickRelease(STAFF_NOTES, r.seen) : null;
  if (!pick) return null;
  return <Popup {...pick.latest} autoOpen={pick.autoOpen} onSeen={markReleaseSeen} className="btn btn--sm" okClass="btn btn--primary" />;
}
