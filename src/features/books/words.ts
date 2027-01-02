// Words and small rules the book screens share.
/** The entry a To do points at stands first, the rest keep their order. */
export const askedFirst = <T extends { id: string }>(rows: T[], on?: string): T[] => (on && rows.some((r) => r.id === on) ? [...rows.filter((r) => r.id === on), ...rows.filter((r) => r.id !== on)] : rows);
export const ACCOUNTS = [['1010', 'Bank account'], ['1100', 'Crypto wallet']] as const;
export const accountName = (code: string | null): string => (code === '1100' ? 'crypto wallet' : 'bank account');
export const INVOICE_STATE: Record<string, [word: string, badge: string]> = { draft: ['Draft', 'off'], due: ['Due', 'queued'], overdue: ['Overdue', 'bad'], paid: ['Paid', 'ok'], void: ['Cancelled', 'off'] };
