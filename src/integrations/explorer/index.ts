// The block explorer adapter: what arrived at a receiving address. Interface, the test chain (fake) and the live
// client. The live client is not written yet: it needs the chains and explorer API keys (open question 2). It fails
// closed, so in live mode no order is ever marked paid by guesswork.
import { call } from '@/lib/db/repo';

export interface Transfer { txid: string; amount: string; confirmations: number; /** when the transfer was made (ISO); without it a person matches the payment */ at?: string }
export interface Explorer { transfers(address: string, token: string, network: string): Promise<Transfer[]> }

export const fakeExplorer: Explorer = {
  // each look adds one confirmation on the test chain, so a test payment confirms over a few ticks
  transfers: (address, token, network) => call<Transfer[]>('fake_chain_find', { p_address: address, p_token: token, p_network: network })
};
export const liveExplorer: Explorer = { transfers: async () => { throw new Error('the live block explorer connection is not configured yet'); } };
export const explorerFor = (mode: string): Explorer => (mode === 'live' ? liveExplorer : fakeExplorer);
