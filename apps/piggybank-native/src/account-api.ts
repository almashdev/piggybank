import { api, http } from './session';
import { createAccount, type Limits } from './account';

/** The customer portal calls, with the member's token. */
export const acct = createAccount(http);
/** How many evidence files a dispute takes and how large one may be: settings, with the standard values without a signal. */
export const evidenceLimits = async (): Promise<Limits> => { const m = await api.meta(); return (m.ok && m.data.evidence) || { files: 5, mb: 10 }; };
