// Money is always shown the same way: $1,234.56 with the currency sign, tabular numerals, and points with their value.
export const usd = (cents: number | string | null | undefined): string => {
  const c = Number(cents ?? 0);
  return `${c < 0 ? '-' : ''}$${(Math.abs(c) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};
export const pts = (n: number | string | null | undefined): string => Number(n ?? 0).toLocaleString('en-US');
export const pct = (bps: number): string => `${(bps / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}%`;
const T = 'America/Toronto';
export const day = (iso: string | null | undefined): string => (iso ? new Date(iso).toLocaleDateString('en-CA', { timeZone: T, month: 'short', day: 'numeric', year: 'numeric' }) : '');
export const at = (iso: string | null | undefined): string => (iso ? new Date(iso).toLocaleString('en-CA', { timeZone: T, month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '');
export const label = (s: string | null | undefined): string => (s ? s.replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase()) : '');
/** The issuer's decline codes in plain words, for the team. */
const DECLINES: Record<string, string> = { mcc_blocked_user: 'Kind of shop blocked by the person', mcc_blocked_program: 'Kind of shop the card does not support', merchant_blocked: 'Shop blocked by the person', channel_disabled: 'Way of paying switched off by the person', '3ds_failed': 'Online check not approved' };
/** What a request for a second Admin is about (pb.card_approval.kind); the app has the same words in admin-form.ts. */
export const APPROVAL: Record<string, string> = { adjust: 'Balance correction', deposit_release: 'Held deposit', tier_rules: 'Tier rules', broadcast: 'Broadcast', case_return: 'Balance return', setting: 'Setting', concierge_refund: 'Concierge refund', prize: 'Leaderboard prize', payout_run: 'Partner payouts', payment_fix: 'Corrected payment', payment_take: 'Recorded payment', account_merge: 'Joined accounts' };
export const declineWord = (code: string): string => DECLINES[code] ?? label(code);
/** One line of the audit log in words; the app has the same in admin-form.ts. A write through the team's door is named by what it did. */
const DID: Record<string, string> = { row_insert: 'Added', row_update: 'Changed', row_delete: 'Removed' };
export function auditWords(r: { action: string; target_kind: string | null; target_id: string | null }): { did: string; on: string } {
  const words = (s: string | null) => (s ?? '').replace(/_/g, ' ');
  if (r.target_kind === 'door') return { did: label(r.target_id), on: '' };
  return { did: DID[r.action] ?? label(r.action), on: [words(r.target_kind), words(r.target_id)].filter(Boolean).join(' ') };
}
/** "USDT on TRC20": how a coin and its network are written everywhere. Names such as Solana keep their own capitals. */
export const routeName = (token: string, network: string): string => `${token.toUpperCase()} on ${networkName(network)}`;
/** How an order was paid: "25.004082 USDT on TRC20", or in dollars from the card balance or with points. Only a crypto payment carries a transaction and extra digits. */
export const paidWith = (i: { paid: string | number; token: string; network: string }): { text: string; crypto: boolean } => /balance|point/i.test(i.network) ? { text: `${Number(i.paid).toFixed(2)} ${i.token} from your ${i.network}`, crypto: false } : { text: `${i.paid} ${routeName(i.token, i.network)}`, crypto: true };
export const networkName = (n: string): string => (/\d/.test(n) || n.length <= 3 ? n.toUpperCase() : n.replace(/^./, (x) => x.toUpperCase()));
/** CSV cell: quoted, and a leading = + - @ is neutralised so a spreadsheet never runs it as a formula; a plain number keeps its minus. */
export const csvCell = (v: unknown): string => { const s = String(v ?? ''); const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s; return `"${safe.replace(/"/g, '""')}"`; };
/** Did it happen within the last so many hours? */
export const recent = (iso: string | null | undefined, hours: number): boolean => !!iso && Date.now() - Date.parse(iso) < hours * 3600_000;
/** Is this time still ahead? (for undo windows and deadlines shown on a page) */
export const future = (iso: string | null | undefined): boolean => !!iso && Date.parse(iso) > Date.now();
