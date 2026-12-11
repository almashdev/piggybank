import { createContext, useContext } from 'react';
import type { StaffMe } from './session';

/** Who is signed in, and how to sign out. Screens read it with useAuth(); App provides it. */
export type Auth = { staff: StaffMe | null; customer: boolean; signOutCustomer: () => Promise<void>; signOutStaff: () => Promise<void> };
export const AuthCtx = createContext<Auth>({ staff: null, customer: false, signOutCustomer: async () => {}, signOutStaff: async () => {} });
export const useAuth = () => useContext(AuthCtx);
