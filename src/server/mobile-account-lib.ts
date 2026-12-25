// The pure parts of the customer mobile endpoints (mobile-account.ts): the allowed card reads and writes, and the clean-up
// of the values an app sends. No server-only import, so node --test can run it.

/** The reads the site's account pages make through app.ch_get (hGet). */
export const READ_OPS = new Set(['home', 'cards', 'funding', 'spend', 'txs', 'tx', 'rewards', 'tier', 'refer', 'leaderboard', 'security', 'sessions_list', 'cases', 'disputes', 'dispute_evidence', 'physical', 'statement', 'data_checks', 'subscriptions', 'thread', 'will_it_work']);
/** The same list as OPS in src/server/actions/card.ts (a test keeps them equal). The card actions that need server work
 *  (quotes, reveal, recovery codes, the physical order, evidence files) have their own routes. */
export const ACT_OPS = new Set(['card_freeze', 'card_unfreeze', 'card_rename', 'card_limits', 'card_controls', 'merchant_block', 'card_new', 'card_delete', 'lost_freeze', 'lost_found', 'lost_gone',
  'pause_set', 'pause_end', 'low_balance', 'pin_set', 'sessions_end', 'session_end', 'email_change_cancel', 'quote_cancel', 'deposit_accept', 'deposit_refund', 'redeem', 'redeem_undo', 'redeem_merch', 'tier_buy',
  'concierge_pay', 'dispute_open', 'dispute_withdraw', 'case_reply', 'support_open', 'not_me', 'leaderboard_set', 'fraud_ok', 'threeds', 'card_activate', 'allow_once', 'card_lock', 'card_category', 'sub_allow',
  'support_send', 'recovery_open', 'vault_pref', 'vault_wait', 'tier_renew', 'wallet_notify', 'concierge_request']);
/** What the card issuer hears at once, so the page and the app show the result and not "in a minute" (the tick stays the safety net). */
export const ISSUER_OPS = new Set(['card_freeze', 'card_unfreeze', 'card_new', 'card_delete', 'card_activate', 'lost_freeze', 'lost_found', 'lost_gone', 'pause_set', 'pause_end', 'not_me', 'fraud_ok', 'threeds', 'allow_once', 'card_controls', 'card_category', 'card_limits', 'merchant_block']);

export type Prim = string | number | boolean;
/** Only flat text, number and true/false values with plain names reach the database, like the site's form fields. */
export function prims(v: unknown): Record<string, Prim> {
  const out: Record<string, Prim> = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    if (!/^[a-z][a-z0-9_]{0,39}$/.test(k)) continue;
    if (typeof x === 'string' && x.length <= 4000) out[k] = x;
    else if (typeof x === 'number' && Number.isFinite(x)) out[k] = x;
    else if (typeof x === 'boolean') out[k] = x;
  }
  return out;
}
export const YEAR = /^20\d{2}$/;
/** The bot's start word for a referral, or null while an account has no code yet (never "ref_null", which pays nobody). */
export const referralStart = (code: string | null | undefined): string | null => (code ? `ref_${code}` : null);
export const MONTH = /^20\d{2}-(0[1-9]|1[0-2])$/;
export const UUID = /^[0-9a-f-]{36}$/;
/** The file name of a statement. */
export const statementName = (month: string, format: 'csv' | 'pdf') => `piggybank-${month}.${format}`;
