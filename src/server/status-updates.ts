import 'server-only';
import { call } from '@/lib/db/repo';
import { queueEmail } from './mail';
import { statusSubUrl } from './public';

/** Asks for the service status by email, from the website's form or the app's: the updates start when the link in the email is opened.
 *  The database holds the rules and the limit; the answer is the same for a new address and a known one. */
export async function askStatusUpdates(address: string): Promise<string> {
  const email = address.trim().toLowerCase();
  if (await call<boolean>('status_sub_ask', { p_email: email })) await queueEmail('status_confirm', email, { link: statusSubUrl(email, 'confirm') });
  return 'Check your email. Open the link in it to start the updates.';
}
