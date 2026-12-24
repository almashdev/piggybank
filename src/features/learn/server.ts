import 'server-only';
import { createLearn, type LearnRpc } from '@almash/kit/src/learn/index.ts';
import { call } from '@/lib/db/repo';

// Guides, academy and investor deck (kit learn, docs/kit/guides-academy-deck.md in the platform repo). Every call is a
// function of schema app from the learn migration. The kit passes the person as `p_staff`; here that is the session id, and
// the database reads the person from the session (app.staff_call), so no call can name somebody else.
const learnRpc: LearnRpc = (fn, args) => {
  if (!('p_staff' in args)) return call(fn, args);
  const { p_staff, ...p } = args;
  return call('staff_call', { p_sid: p_staff, p_fn: fn, p });
};
export const learn = createLearn(learnRpc);
export const LEARN = { guide: '/staff/guide', academy: '/staff/academy', setup: '/admin/academy', deck: '/admin/deck' } as const;
