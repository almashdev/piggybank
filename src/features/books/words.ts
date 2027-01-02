// Words and small rules the book screens share.
/** The entry a To do points at stands first, the rest keep their order. */
export const askedFirst = <T extends { id: string }>(rows: T[], on?: string): T[] => (on && rows.some((r) => r.id === on) ? [...rows.filter((r) => r.id === on), ...rows.filter((r) => r.id !== on)] : rows);
export const ACCOUNTS = [['1010', 'Bank account'], ['1100', 'Crypto wallet']] as const;
export const accountName = (code: string | null): string => (code === '1100' ? 'crypto wallet' : 'bank account');
export const INVOICE_STATE: Record<string, [word: string, badge: string]> = { draft: ['Draft', 'off'], due: ['Due', 'queued'], overdue: ['Overdue', 'bad'], paid: ['Paid', 'ok'], void: ['Cancelled', 'off'] };
/** What a payment can be for: an invoice we sent, a licence invoice or an order, with what is still due. */
export interface Target { target: string; name: string; currency: string; due_cents: number }
/** A payment that waits for a second Admin: how much, and its request. */
export interface Waits { cents: number; approval: string }
/** What the parts leave of a payment, in cents; below zero when they are more. Null when something is not a number. */
export function partsLeft(total: string, parts: ReadonlyArray<{ amount: string }>): number | null {
  const cents = (s: string): number => (/^\d+(\.\d{1,2})?$/.test(s.replace(/[,\s]/g, '')) ? Math.round(Number(s.replace(/[,\s]/g, '')) * 100) : NaN);
  if (!total.trim()) return null;
  const left = cents(total) - parts.reduce((s, x) => s + (x.amount.trim() ? cents(x.amount) : 0), 0);
  return Number.isNaN(left) ? null : left;
}
const lastOpen = (parts: ReadonlyArray<{ amount: string }>): boolean => parts.length > 1 && !parts.at(-1)!.amount.trim();
/** What an empty last part takes, for its box: "40.00". Empty when nothing is left, or when it is not the empty last one. */
export const restFor = (n: number, total: string, parts: ReadonlyArray<{ amount: string }>): string => { const left = partsLeft(total, parts); return n === parts.length - 1 && lastOpen(parts) && left !== null && left > 0 ? (left / 100).toFixed(2) : ''; };
/** The line under a split payment. */
export function partsHint(total: string, parts: ReadonlyArray<{ amount: string }>, say: (cents: number) => string): string {
  const left = partsLeft(total, parts);
  if (left === null) return total.trim() ? 'Use numbers such as 100.00.' : 'Enter the amount of the payment first.';
  if (left < 0) return `The parts are ${say(-left)} more than the payment.`;
  if (lastOpen(parts)) return left ? `The last part takes the rest: ${say(left)}.` : 'Nothing is left for the last part. Remove it, or lower another one.';
  return left ? `${say(left)} is not placed yet. Leave the last amount empty and it takes the rest.` : 'The parts add up.';
}
/** When one Admin is not enough. The database has the same rule (app._second_admin). */
export const secondAdminRule = (limit: number): string => `One Admin may do up to $${Number(limit)} alone in 24 hours, everything added up. Above that, or when a currency has no rate in US dollars today, a second Admin approves it first.`;
