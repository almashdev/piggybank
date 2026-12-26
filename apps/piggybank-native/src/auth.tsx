import { createContext, useContext } from 'react';
import type { StaffMe } from './session';
import type { Place } from './links';

/** Who is signed in, and the ways in and out. Screens read it with useAuth(); App provides it. */
export type Auth = {
  staff: StaffMe | null; customer: boolean; test: boolean;
  signOutCustomer: () => Promise<void>; signOutStaff: () => Promise<void>;
  /** Opens the sign-in over the app; it can be closed without signing in. */
  askSignIn: (kind: 'customer' | 'staff') => void;
  signedIn: (token: string) => Promise<void>; staffIn: (me: StaffMe) => void;
  go: (p: Place) => void;
  /** Opens one cardholder's account, read only, over the whole app (an Admin); the answer is the refusal in words. */
  viewAccount: (id: string, name: string) => Promise<string | null>; leaveView: () => Promise<void>;
};
const nothing = async () => {};
export const AuthCtx = createContext<Auth>({ staff: null, customer: false, test: false, signOutCustomer: nothing, signOutStaff: nothing, askSignIn: () => {}, signedIn: nothing, staffIn: () => {}, go: () => {}, viewAccount: async () => null, leaveView: nothing });
export const useAuth = () => useContext(AuthCtx);
