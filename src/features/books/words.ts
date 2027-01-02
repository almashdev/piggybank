// Words and small rules the book screens share.
/** The entry a To do points at stands first, the rest keep their order. */
export const askedFirst = <T extends { id: string }>(rows: T[], on?: string): T[] => (on && rows.some((r) => r.id === on) ? [...rows.filter((r) => r.id === on), ...rows.filter((r) => r.id !== on)] : rows);
export const ACCOUNTS = [['1010', 'Bank account'], ['1100', 'Crypto wallet']] as const;
export const accountName = (code: string | null): string => (code === '1100' ? 'crypto wallet' : 'bank account');
export const INVOICE_STATE: Record<string, [word: string, badge: string]> = { draft: ['Draft', 'off'], due: ['Due', 'queued'], overdue: ['Overdue', 'bad'], paid: ['Paid', 'ok'], void: ['Cancelled', 'off'] };
/** What a payment can be for: an invoice we sent, a licence invoice or an order, with what is still due. */
export interface Target { target: string; name: string; currency: string; due_cents: number }
/** What is not placed yet, in cents: an empty last part takes the rest. Null when something is not a number. */
export function leftToPlace(total: string, parts: ReadonlyArray<{ amount: string }>): number | null {
  const cents = (s: string): number => (/^\d+(\.\d{1,2})?$/.test(s.replace(/[,\s]/g, '')) ? Math.round(Number(s.replace(/[,\s]/g, '')) * 100) : NaN);
  if (!total.trim()) return null;
  const sum = parts.reduce((s, x) => s + (x.amount.trim() ? cents(x.amount) : 0), 0), left = cents(total) - sum;
  return Number.isNaN(left) ? null : left > 0 && parts.length > 1 && !parts.at(-1)!.amount.trim() ? 0 : left;
}
