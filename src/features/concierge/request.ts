import { day } from '@/features/card/format';

// A concierge request as the account pages show it (app._cg_json).
export interface Req { id: string; status: string; created_at: string; note: string | null; category: string | null; date_from: string | null; date_to: string | null; budget: string | null; again: boolean; offer_id: string; paid_from: string | null; /** recorded by hand so far, while the order is part paid */ part_cents?: number; paid_cents: number | null; paid_points: number | null;
  offer: string; business: string; amount: string | null; token: string | null; network: string | null; pay_amount: string | null; address: string | null; expires_at: string | null; confirmations: number | null; who: string | null;
  price: string | null; discount: string | null; promo_code: string | null; tax_label: string | null; tax_rate: string | null; tax_amount: string | null; tax_included: boolean | null; invoice_id: string | null; reviewed: boolean; decline_reason?: string | null; asks?: Ask[] }
/** A question of the business about one request, and the cardholder's answer. */
export interface Ask { id: number; question: string; asked_at: string; answer: string | null; answered_at: string | null }
export const CATS: Array<[string, string]> = [['travel', 'Travel'], ['stay', 'A place to stay'], ['tickets', 'Tickets and events'], ['dining', 'Restaurants'], ['shopping', 'Shopping'], ['other', 'Something else']];
const date = (d: string) => day(`${d}T12:00:00Z`);
/** Coins worth one dollar: a quote in one of these can be paid from the card balance. */
export const STABLE = ['USDT', 'USDC', 'DAI', 'PYUSD'];
/** The kind, the dates and the budget of a request, in one line. */
export const details = (r: Req) => [CATS.find(([k]) => k === r.category)?.[1], r.date_from && (r.date_to && r.date_to !== r.date_from ? `${date(r.date_from)} to ${date(r.date_to)}` : date(r.date_from)), r.budget && `budget $${Number(r.budget).toLocaleString('en-US')}`].filter(Boolean).join(' · ');
