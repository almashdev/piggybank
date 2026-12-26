import 'server-only';
import { sendLeadEmail, type LeadEmailResult } from '@almash/kit/email';
import { dbMessage } from '@/lib/db/repo';
import { investorDeps } from './investor';
import { publicSettings } from './public';

/** One email to a lead, for the website's action and the app: made here, never on the phone or in the browser. `send` is the door, as the person who signed in. */
export async function sendLead(from: string, id: string, v: { subject: string; body: string }, send: (p: Record<string, unknown>) => Promise<unknown>): Promise<LeadEmailResult> {
  const f = await publicSettings();
  return sendLeadEmail({ brand: { ...investorDeps().brand, footer: [f.legal_entity, f.postal_address].filter(Boolean).join(', ') || 'PiggyBank' }, id, subject: v.subject, body: v.body, from, send, refusal: dbMessage });
}
