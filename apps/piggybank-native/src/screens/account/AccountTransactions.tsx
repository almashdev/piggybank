import { useState } from 'react';
import { Sheet, Button, Field, H2, P } from '@almash/kit/native-app/ui';
import { acct } from '../../account-api';
import { ListScreen } from '../../load';
import { useNav } from '../../nav';
import { shareFile } from '../../share';
import { MONTHS, at, label, usd, type Spend } from '../../account';
import { Bar, Choice, Embed, Hint, Section, useRun } from './parts';

// Payments: this month's spend, then every payment with search (pull down a little), filters and the statement.
const FILTERS = [['', 'Any'], ['pending', 'Pending'], ['settled', 'Settled'], ['declined', 'Declined'], ['reversed', 'Released']] as const;
function SpendBox() {
  return (
    <Embed load={() => acct.spend()}>
      {(s: Spend) => (
        <Section title={`This month: ${usd(s.total_cents)}`}>
          <Hint>{s.previous_cents ? `${s.total_cents - s.previous_cents >= 0 ? 'Up' : 'Down'} ${usd(Math.abs(s.total_cents - s.previous_cents))} on last month.` : 'Nothing spent last month.'} Fees paid this year: {usd(s.fees_year_cents)} (only the funding fee).</Hint>
          {s.categories.map((c) => <Bar key={c.category} value={c.cents} max={Math.max(...s.categories.map((x) => x.cents), 1)} text={`${c.category} ${usd(c.cents)}`} />)}
          {s.merchants.length ? <Hint>Top merchants: {s.merchants.slice(0, 3).map((m) => `${m.merchant} ${usd(m.cents)}`).join(' · ')}</Hint> : null}
          {s.subscriptions.length ? <><H2>Repeat payments we noticed</H2>{s.subscriptions.map((x) => <P key={x.merchant_id}>{x.merchant}: {usd(x.last_cents)} last time, {x.months} months. Block it in Cards if you no longer want it.</P>)}</> : null}
        </Section>
      )}
    </Embed>
  );
}
export function AccountTransactions() {
  const nav = useNav();
  const [f, setF] = useState({ status: '', category: '', from: '', to: '' });
  const [draft, setDraft] = useState(f);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [cats, setCats] = useState<string[]>([]);
  const [sheet, setSheet] = useState<null | 'filter' | 'statement'>(null);
  const [month, setMonth] = useState(MONTHS(1)[0]!);
  const [fmt, setFmt] = useState<'csv' | 'pdf'>('csv');
  const { busy, run, note } = useRun();
  return (
    <>
      <ListScreen
        load={async () => { const r = await acct.txs({ ...f, page }); if (r.ok) { setTotal(r.data.total); setCats(r.data.categories); } return r; }}
        deps={[f, page]}
        rows={(d) => d.rows.map((t) => ({ id: t.id, title: t.merchant, detail: `${at(t.at)} · ${t.category}${t.card ? ` · ${t.card}` : ''}${t.decline ? ` · ${t.decline.reason}` : ''}${t.points ? ` · ${t.points} pts` : ''}`, trailing: `${usd(t.amount_cents)} · ${label(t.status)}`, onPress: () => nav.push('AccountTransactionsItem', { id: t.id }) }))}
        empty={{ title: 'No payments match', body: 'Your first tap will show up here in seconds.' }}
        actions={[{ id: 'topup', label: 'Top up' }, { id: 'filter', label: 'Filter' }, { id: 'statement', label: 'Statement' }]}
        onAction={(id) => { if (id === 'topup') nav.push('AccountTopup'); else setSheet(id === 'filter' ? 'filter' : 'statement'); }}
        header={<><SpendBox /><Button title="Top up" onPress={() => nav.push('AccountTopup')} />
          {page > 1 || total > page * 50 ? <><Button title="Newer" kind="quiet" disabled={page <= 1} onPress={() => setPage(page - 1)} /><Button title="Older" kind="quiet" disabled={total <= page * 50} onPress={() => setPage(page + 1)} /></> : null}</>} />
      <Sheet open={sheet === 'filter'} onClose={() => setSheet(null)} title="Filter payments">
        <Choice value={draft.status} options={FILTERS.map(([v, l]) => [v, l] as [string, string])} onChange={(v) => setDraft({ ...draft, status: v })} />
        {cats.length ? <Choice value={draft.category} options={[['', 'Any category'], ...cats.map((c) => [c, c] as [string, string])]} onChange={(v) => setDraft({ ...draft, category: v })} /> : null}
        <Field label="From (YYYY-MM-DD)" value={draft.from} onChangeText={(v) => setDraft({ ...draft, from: v })} keyboardType="numbers-and-punctuation" maxLength={10} />
        <Field label="To (YYYY-MM-DD)" value={draft.to} onChangeText={(v) => setDraft({ ...draft, to: v })} keyboardType="numbers-and-punctuation" maxLength={10} />
        <Button title="Filter" onPress={() => { setF(draft); setPage(1); setSheet(null); }} />
        <Button title="Clear" kind="quiet" onPress={() => { const z = { status: '', category: '', from: '', to: '' }; setDraft(z); setF(z); setPage(1); setSheet(null); }} />
      </Sheet>
      <Sheet open={sheet === 'statement'} onClose={() => setSheet(null)} title="Statement">
        <P>Choose a month. CSV opens the share sheet as text; PDF is saved as a file you can send or print.</P>
        <Choice value={month} options={MONTHS(12).map((m) => [m, m] as [string, string])} onChange={setMonth} />
        <Choice value={fmt} options={[['csv', 'CSV'], ['pdf', 'PDF']]} onChange={setFmt} />
        <Button title="Get the statement" busy={busy} onPress={() => run(async () => { const r = await acct.statement(month, fmt); if (r.ok) await shareFile(r.data); return r.ok ? { ok: true as const, data: { say: 'Statement ready.' } } : r; })} />
        {note}
      </Sheet>
    </>
  );
}
