// A month's statement as CSV and PDF, from the database's statement read. No card number exists to put in either.
import { ledgerPdf } from '@almash/kit/ledger/pdf';
import { at, csvCell, day, usd } from './format';
import type { TxJson } from './ui';

export interface Statement { month: string; holder: string; opening_cents: number; closing_cents: number; points_earned: number; points_used: number;
  topups: Array<{ at: string; sent: string; network: string; gross_cents: number; fee_cents: number; net_cents: number }>;
  lines: Array<{ at: string; memo: string; kind: string; cents: number; balance_cents: number; tx: string | null }>; transactions: TxJson[] }

/** CSV columns as CARD_SPEC 3.6: date, posted date, merchant, MCC, category, amount, currency, card, status, points, running balance. */
export function statementCsv(s: Statement): string {
  const after = new Map<string, number>();
  for (const l of s.lines) if (l.tx) after.set(l.tx, l.balance_cents);
  const head = ['date', 'posted_date', 'merchant', 'mcc', 'category', 'amount', 'currency', 'card', 'status', 'points', 'balance_after'];
  const rows = s.transactions.map((t) => [day(t.at), t.settled_at ? day(t.settled_at) : '', t.merchant, t.mcc ?? '', t.category, (t.amount_cents / 100).toFixed(2), t.currency, t.card ?? '', t.status, t.points,
    after.has(t.id) ? (after.get(t.id)! / 100).toFixed(2) : '']);
  return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
export async function statementPdf(s: Statement): Promise<Uint8Array> {
  const spend = s.transactions.filter((t) => t.kind === 'purchase' && t.status === 'settled').reduce((a, t) => a - t.amount_cents, 0);
  const refunds = s.transactions.filter((t) => t.kind === 'refund').reduce((a, t) => a + t.amount_cents, 0);
  const fees = s.topups.reduce((a, t) => a + t.fee_cents, 0);
  return ledgerPdf(`PiggyBank statement ${s.month}`, `${s.holder} · Opening ${usd(s.opening_cents)} · Closing ${usd(s.closing_cents)} · Amounts in USD`, [
    { title: 'Summary', head: ['Item', 'Amount'], rows: [['Opening balance', usd(s.opening_cents)], ['Top-ups on card', usd(s.topups.reduce((a, t) => a + t.net_cents, 0))], ['Funding fees (the only fee)', usd(fees)],
      ['Spend', usd(spend)], ['Refunds', usd(refunds)], ['Points earned', String(s.points_earned)], ['Points used', String(s.points_used)], ['Closing balance', usd(s.closing_cents)]] },
    { title: 'Top-ups', head: ['When', 'Sent', 'Network', 'Value', 'Fee', 'On card'], rows: s.topups.map((t) => [at(t.at), t.sent, t.network, usd(t.gross_cents), usd(t.fee_cents), usd(t.net_cents)]) },
    { title: 'Every movement', head: ['When', 'What', 'Amount', 'Balance after'], rows: s.lines.map((l) => [at(l.at), l.memo, usd(l.cents), usd(l.balance_cents)]) }
  ]);
}
