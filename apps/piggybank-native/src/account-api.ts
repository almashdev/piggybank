import { http } from './session';
import { createAccount } from './account';

/** The customer portal calls, with the member's token. */
export const acct = createAccount(http);
