import 'server-only';
import { createLeadsRoute, leadOp, type LeadsDeps } from '@almash/kit/leads/server';
import { call } from '@/lib/db/repo';
import { getSession, ipHash } from '@/lib/server/session';
import { dailyKey } from './public';

// A form left unfinished (REQ-112): the contact typed into it, kept by the site's /api/lead/typed and the app. The database (lead_typed) makes a
// lead of it when the person does not send the form. Nothing is ever written to them by the site.
const deps: LeadsDeps = {
  rpc: async <T,>(name: Parameters<LeadsDeps['rpc']>[0], p: Record<string, unknown>) =>
    (name === 'lead_typed' || name === 'lead_form_done' || name === 'lead_forget' ? call<T>(name, { p }) : (null as T)),   // no phone box here
  forms: { home: { finish: false }, contact: { finish: false }, licensing: { finish: false } },
  // the limit fails closed: when the check cannot run, nothing is kept
  visitor: dailyKey, limit: async (action, max, window) => (await call<boolean>('rate_check', { p_key: `${action}:${await ipHash()}`, p_limit: max, p_window: window }).catch(() => false)) !== false,
  account: async () => null, staff: async () => !!(await getSession())
};
export const unsentRoute = createLeadsRoute(deps);
export const unsentFromApp = (b: unknown) => leadOp({ ...deps, staff: undefined }, b && typeof b === 'object' && !Array.isArray(b) ? (b as Record<string, unknown>) : {});
