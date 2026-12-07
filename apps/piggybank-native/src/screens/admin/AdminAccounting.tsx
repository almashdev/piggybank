import { useState } from 'react';
import { Button, Field, P, Row } from '@almash/kit/native-app/ui';
import { adminApi } from '../../admin-api';
import type { FieldDef } from '../../admin-form';
import { Form, Page, Section, shareText } from './kit';

// Accounting (the in-house ledger): the trial balance, profit and loss, balance sheet, general ledger, GST/HST return and what is
// owed to partners, manual entries, month close, and the CSV through the share sheet. The PDF is a website download only.
interface Ledger { views: Record<string, string>; view: string; from: string; to: string; currency: string; problems: number; accounts: Array<{ code: string; name: string }>; periods: Array<{ month: string; closed_at: string; by: string | null }>;
  tables: Array<{ title: string; head: string[]; rows: string[][] }>; csv: string; file: string }
const LINES = [1, 2, 3, 4];
const VIEWS: Array<[string, string]> = [['tb', 'Trial balance'], ['pl', 'Profit and loss'], ['bs', 'Balance sheet'], ['gl', 'General ledger'], ['tax', 'GST/HST return'], ['payouts', 'Payouts owed'], ['journal', 'Manual entries']];
export function AdminAccounting() {
  const [view, setView] = useState('tb');
  const [from, setFrom] = useState(''), [to, setTo] = useState(''), [account, setAccount] = useState('');
  const [applied, setApplied] = useState({ from: '', to: '', account: '' });
  return <Page deps={[view, applied.from, applied.to, applied.account]} load={() => adminApi.post<Ledger>('/admin/accounting', { view, ...applied })} empty={{ title: 'Nothing in this period.' }}
    filter={{ title: 'View', options: VIEWS, value: view, onChange: setView }}
    blocks={(d, reload) => {
      const entry: FieldDef[] = [{ key: 'posted_on', label: 'Date', kind: 'date' }, { key: 'memo', label: 'What it is for', required: true }, { key: 'ref', label: 'Reference (optional)' },
        ...LINES.flatMap((i): FieldDef[] => [{ key: `account_${i}`, label: `Account ${i}`, kind: 'select', options: [['', 'None'], ...d.accounts.map((a) => [a.code, `${a.code} ${a.name}`] as [string, string])], init: '' }, { key: `debit_${i}`, label: `Debit ${i}`, kind: 'digits' }, { key: `credit_${i}`, label: `Credit ${i}`, kind: 'digits' }])];
      return [
        { id: 'intro', node: <Section title="Accounting" hint={`PiggyBank keeps its own books. Every concierge invoice, referral commission and commission payment is posted as a balanced entry within a minute, once. Amounts are in ${d.currency}. Dates are Toronto dates.`}>
          {view === 'tb' || view === 'bs' ? null : <Field label="From (YYYY-MM-DD)" value={from} onChangeText={setFrom} autoCapitalize="none" placeholder={d.from} />}
          <Field label={view === 'tb' || view === 'bs' ? 'As of (YYYY-MM-DD)' : 'To (YYYY-MM-DD)'} value={to} onChangeText={setTo} autoCapitalize="none" placeholder={d.to} />
          {view === 'gl' ? <Field label="Account (blank: all)" value={account} onChangeText={setAccount} keyboardType="number-pad" maxLength={4} placeholder="2000" /> : null}
          <Button title="Show" onPress={() => setApplied({ from, to, account })} />
          <Button title="Share the CSV" kind="quiet" onPress={() => shareText(d.csv, d.file)} /></Section> },
        ...(view === 'journal' && d.problems > 0 ? [{ id: 'prob', node: <P>{`${d.problems} money events could not be posted. They are on the to do list.`}</P> }] : []),
        ...d.tables.flatMap((t, ti) => [{ id: `h-${ti}`, node: <Section title={t.title} /> }, ...(t.rows.length ? t.rows : [['Nothing in this period.']]).map((r, i) => ({ id: `t-${ti}-${i}`, find: r.join(' '), node: <Row title={r[0] ?? ''} detail={r.slice(1).map((c, k) => (t.head[k + 1] ? `${t.head[k + 1]}: ${c}` : c)).join(', ') || undefined} /> }))]),
        ...(view === 'journal' ? [
          { id: 'manual', node: <Section title="Write a manual entry" hint="For what the site does not post itself: bank or wallet fees, GST/HST paid on bills (account 1300), a remittance to the CRA, an opening balance. Debits must equal credits. Entries are never changed; reverse one instead."><Form fields={entry} name="ledger_entry" submit="Post the entry" done="Posted." onDone={reload} /></Section> },
          { id: 'reverse', node: <Section title="Reverse a manual entry"><Form fields={[{ key: 'id', label: 'Entry number', kind: 'digits', required: true }]} name="ledger_entry" set={{ action: 'reverse' }} submit="Reverse it" done="Reversed with a new entry." confirm="Reverse this entry with a new one?" onDone={reload} /></Section> },
          { id: 'close', node: <Section title="Close a month" hint="A closed month takes no manual entries; anything the site posts for it lands on the first open day after. Close a month once the wallet and bank records match."><Form fields={[{ key: 'month', label: 'Month (any day in it, YYYY-MM-DD)', kind: 'date', required: true }]} name="ledger_period" submit="Close the month" done="Closed." confirm="Close this month?" onDone={reload} /></Section> },
          ...d.periods.map((p) => ({ id: `m-${p.month}`, node: <Row title={String(p.month).slice(0, 7)} detail={`Closed ${String(p.closed_at).slice(0, 10)}${p.by ? ` by ${p.by}` : ''}`} /> })),
          ...(d.periods.length ? [{ id: 'reopen', node: <Section title="Reopen a month"><Form fields={[{ key: 'month', label: 'Month', kind: 'select', options: d.periods.map((p) => [String(p.month), String(p.month).slice(0, 7)] as [string, string]), required: true }]} name="ledger_period" set={{ action: 'reopen' }} submit="Reopen" confirm="Reopen this month?" onDone={reload} /></Section> }] : [])] : [])];
    }} />;
}
