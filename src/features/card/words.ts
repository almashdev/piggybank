// The words a cardholder reads for the state of a card, a payment and a concierge request, and the kinds of notices. The app has
// the same list (apps/piggybank-native/src/words.ts); a test there keeps the two equal.
export const CARD_WORD: Record<string, string> = { active: 'Active', frozen: 'Frozen', pending_issue: 'Being made', pending_ship: 'Being made and sent', shipped: 'On its way', terminated: 'Ended' };
/** A card's state. Once the parcel left it is on its way, also while the card itself still waits for the issuer. */
export const cardWord = (status: string, ship?: string | null): string => CARD_WORD[status.startsWith('pending') && (ship === 'shipped' || ship === 'delivered') ? 'shipped' : status] ?? status;
export const PAY_WORD: Record<string, string> = { pending: 'Pending', settled: 'Paid', declined: 'Declined', reversed: 'Cancelled', refunded: 'Refunded' };
export const REQUEST_WORD: Record<string, string> = { requested: 'Waiting for a price', quoted: 'Price ready', paid: 'Paid', expired: 'Expired', cancelled: 'Cancelled', declined: 'Declined' };
export const NOTICE: Record<string, string> = { card: 'Your cards', transactions: 'Payments, declines and refunds', funding: 'Top-ups', rewards: 'Points and tiers', cases: 'Cases and disputes', concierge: 'Concierge orders', support: 'Support replies', account: 'Account and security', news: 'News from PiggyBank' };
