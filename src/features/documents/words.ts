import { type Person, rolesOf } from '../growth/role.ts';
import type { SignWords } from '@almash/kit/src/sign-docs/model.ts';

// The words of PDFs to sign for each role, for the website and the app.
export const SIGN_TZ = 'America/Toronto';
const FIND: Record<string, string> = { support: 'a lead, or someone who got a document before', growth: 'someone who got a document before' };
export const signWords = (role: string): SignWords => ({ brand: 'PiggyBank', find: FIND[role] ?? 'a lead, business, applicant, investor or partner', timeZone: SIGN_TZ, base: '/staff/documents', api: '/api/staff/sign-doc',
  party: { lead: 'Lead', business: 'Business', applicant: 'Applicant', investor: 'Investor', partner: 'Referral partner', contact: 'Contact', cardholder: 'Cardholder' } });
/** Who sees a document, said on the page of each role. */
export const whoSees = (s: Person): string => (s.role === 'support' || s.role === 'growth' ? `You see the documents of the ${rolesOf(s).map((r) => (r === 'growth' ? 'Growth' : 'Support')).join(' and the ')} desk. Admins see them too.` : 'Support and Growth see the documents of their own desk. Yours stay with the Admins.');
