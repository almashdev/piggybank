// A statement for a month or a whole year, as CSV and PDF, from the database's statement read. No card number exists to put in either.
import { ledgerPdf } from '@almash/kit/ledger/pdf';
import { at, csvCell, day, usd } from './format.ts';
import type { TxJson } from './ui.tsx';

export interface Statement { month: string; holder: string; opening_cents: number; closing_cents: number; points_earned: number; points_used: number;
  topups: Array<{ at: string; sent: string; network: string; gross_cents: number; fee_cents: number; net_cents: number }>;
  lines: Array<{ at: string; memo: string; kind: string; cents: number; balance_cents: number; tx: string | null }>; transactions: TxJson[] }

const KIND: Record<string, string> = { topup: 'Top-up', tier_bought: 'Tier', referral_paid: 'Referral', leaderboard_prize: 'Prize', points_credit: 'Points', points_credit_undo: 'Points', concierge_paid: 'Concierge', concierge_refund: 'Concierge',
  balance_returned: 'Balance return', admin_adjust: 'Correction', physical_card: 'Physical card', physical_card_refund: 'Physical card', issuer_fee: 'Issuer fee', issuer_fee_back: 'Issuer fee', issuer_adjust: 'Adjustment' };
/** CSV, one line for everything that moved or tried to move the balance, oldest first: payments, and top-ups with their
 *  fee, tiers, referral earnings and so on. Columns as CARD_SPEC 3.6, then type and fee. */
export function statementCsv(s: Statement): string {
  const after = new Map<string, number>(), paid = new Set(s.transactions.map((t) => t.id));
  for (const l of s.lines) if (l.tx) after.set(l.tx, l.balance_cents);
  const head = ['date', 'posted_date', 'merchant', 'mcc', 'category', 'amount', 'currency', 'card', 'status', 'points', 'balance_after', 'type', 'fee'];
  const money = (c: number) => (c / 100).toFixed(2);
  const payments = s.transactions.map((t) => ({ at: t.at, row: [day(t.at), t.settled_at ? day(t.settled_at) : '', t.merchant, t.mcc ?? '', t.category, money(t.amount_cents), t.currency, t.card ?? '', t.status, t.points,
    after.has(t.id) ? money(after.get(t.id)!) : '', t.kind === 'refund' ? 'Refund' : 'Payment', ''] }));
  // a top-up's line in the ledger carries its deposit's amount: the fee and what was sent come from the top-up itself
  const tops = [...s.topups];
  const rest = s.lines.filter((l) => !l.tx || !paid.has(l.tx)).map((l) => {
    const i = l.kind === 'topup' ? tops.findIndex((t) => t.net_cents === l.cents) : -1, t = i < 0 ? null : tops.splice(i, 1)[0]!;
    return { at: l.at, row: [day(l.at), day(l.at), t ? `Top-up ${t.sent} on ${t.network}` : l.memo, '', '', money(l.cents), 'USD', '', 'settled', '', money(l.balance_cents), KIND[l.kind] ?? 'Other', t ? money(t.fee_cents) : ''] };
  });
  return [head, ...[...payments, ...rest].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).map((x) => x.row)].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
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
