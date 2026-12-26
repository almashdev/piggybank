import 'server-only';
import { VIEWS, isDay, isView, ledgerCsv, ledgerTables } from '@almash/kit/ledger';
import { ledgerPdf } from '@almash/kit/ledger/pdf';

// A view of the books for the accountant: the same question, tables and files on the website and in the app.
const WORDS = { party: 'Partner', payee: 'Partner' };
type Books = Record<string, unknown>;
type View = keyof typeof VIEWS;
/** What to ask the database for, from an address or a form; null when the view is not one of ours. */
export function ledgerAsk(field: (key: 'view' | 'from' | 'to' | 'account') => string): ({ view: View } & Books) | null {
  const view = field('view');
  if (!isView(view)) return null;
  return { view: view as View, ...(isDay(field('from')) ? { from: field('from') } : {}), ...(isDay(field('to')) ? { to: field('to') } : {}), ...(/^\d{4}$/.test(field('account')) ? { account: field('account') } : {}) };
}
export const ledgerRows = (d: Books) => ledgerTables(d, false, WORDS);
export const ledgerCsvOf = (d: Books) => ledgerCsv(ledgerTables(d, true, WORDS));
export const ledgerName = (view: View, d: Books) => `piggybank-${VIEWS[view].toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${String(d.from)}-to-${String(d.to)}`;
export const ledgerPdfOf = (view: View, d: Books) => ledgerPdf(`PiggyBank: ${VIEWS[view]}`, `${view === 'tb' || view === 'bs' ? `As of ${String(d.to)}` : `${String(d.from)} to ${String(d.to)}`}, in ${String(d.currency)}`, ledgerRows(d));
