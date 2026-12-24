import { useState } from 'react';
import { View } from 'react-native';
import { Button, Dot, H2, P, Sheet } from '../../ui/ui';
import { DateField, PickField } from '../../ui/pickers';
import { space, useTheme } from '../../ui/theme';
import { acct } from '../../account-api';
import { ListScreen } from '../../load';
import { useNav } from '../../nav';
import { shareFile } from '../../share';
import { MONTHS, day, txState, usd, type Spend } from '../../account';
import { monthName } from '../../dates';
import { Bar, Choice, Embed, Hint, Section, useRun } from './parts';

// Payments: this month's spend, then every payment by day. Search, filters and the statement stand above the list.
const FILTERS: Array<[string, string]> = [['', 'All'], ['pending', 'Pending'], ['settled', 'Settled'], ['declined', 'Declined'], ['reversed', 'Released']];
const NONE = { status: '', category: '', from: '', to: '' };
function SpendBox() {
  return (
    <Embed load={() => acct.spend()}>
      {(s: Spend) => (
        <Section title={`This month: ${usd(s.total_cents)}`}>
          <Hint>{`${s.previous_cents ? `${s.total_cents - s.previous_cents >= 0 ? 'Up' : 'Down'} ${usd(Math.abs(s.total_cents - s.previous_cents))} on last month.` : 'Nothing spent last month.'} Fees paid this year: ${usd(s.fees_year_cents)}, only the funding fee.`}</Hint>
          {s.categories.map((c) => <Bar key={c.category} value={c.cents} max={Math.max(...s.categories.map((x) => x.cents), 1)} text={`${c.category} ${usd(c.cents)}`} />)}
          {s.merchants.length ? <Hint>{`Top merchants: ${s.merchants.slice(0, 3).map((m) => `${m.merchant} ${usd(m.cents)}`).join(', ')}`}</Hint> : null}
          {s.subscriptions.length ? <><H2>Repeat payments we noticed</H2>{s.subscriptions.map((x) => <Repeat key={x.merchant_id} x={x} />)}</> : null}
        </Section>
      )}
    </Embed>
  );
}
function Repeat({ x }: { x: Spend['subscriptions'][number] }) {
  const { busy, run, note } = useRun();
  return <View style={{ gap: space.s }}><P>{`${x.merchant}: ${usd(x.last_cents)} last time, ${x.months} months in a row.`}</P><Button title={`Block ${x.merchant}`} kind="quiet" busy={busy} confirm={{ title: `Block ${x.merchant}?`, body: 'Its next payment is declined. You can allow it again under Cards.', yes: 'Block' }} onPress={() => run(() => acct.act('merchant_block', { merchant_id: x.merchant_id, on: true }))} />{note}</View>;
}
export function AccountTransactions() {
  const nav = useNav();
  const { c } = useTheme();
  const [f, setF] = useState(NONE);
  const [draft, setDraft] = useState(NONE);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [cats, setCats] = useState<string[]>([]);
  const [sheet, setSheet] = useState<null | 'filter' | 'statement'>(null);
  const [month, setMonth] = useState(MONTHS(1)[0]!);
  const [fmt, setFmt] = useState<'csv' | 'pdf'>('pdf');
  const { busy, run, note } = useRun();
  const plain = page === 1 && Object.values(f).every((v) => !v);
  const extra = [f.category, f.from && `from ${f.from}`, f.to && `to ${f.to}`].filter(Boolean).join(', ');
  const more = total > page * 50;
  return (
    <>
      <ListScreen keep={plain ? 'txs' : undefined}
        load={async () => { const r = await acct.txs({ ...f, page }); if (r.ok) { setTotal(r.data.total ?? 0); setCats(r.data.categories ?? []); } return r; }}
        deps={[f, page]}
        rows={(d) => [...(d.rows ?? []).map((t) => { const s = txState(t); return { id: t.id, group: day(t.at), title: t.merchant, lead: <Dot letter={t.merchant} tone={s.tone === 'bad' ? c.bad : undefined} />, detail: [t.decline?.reason ?? t.category, t.card, t.points ? `${t.points} points` : ''].filter(Boolean).join(' · '), trailing: usd(t.amount_cents), state: s.text, tone: s.tone, onPress: () => nav.push('AccountTransactionsItem', { id: t.id }) }; }),
          ...(more ? [{ id: 'older', title: 'Older payments', detail: `Page ${page} of ${Math.ceil(total / 50)}`, onPress: () => setPage(page + 1) }] : []), ...(page > 1 ? [{ id: 'newer', title: 'Newer payments', onPress: () => setPage(page - 1) }] : [])]}
        empty={plain ? { title: 'No payments yet', body: 'Your first payment shows up here in seconds.' } : { title: 'No payments match', body: 'Change or clear the filter.' }}
        actions={[{ id: 'filter', label: extra ? 'Filter: on' : 'Filter' }, { id: 'statement', label: 'Statement' }, { id: 'topup', label: 'Top up' }]}
        onAction={(id) => { if (id === 'topup') nav.push('AccountTopup'); else { setDraft(f); setSheet(id === 'filter' ? 'filter' : 'statement'); } }}
        header={<><SpendBox /><Choice value={f.status} options={FILTERS} onChange={(status) => { setF({ ...f, status }); setPage(1); }} />
          {extra ? <><Hint>{`Showing ${extra}.`}</Hint><Button title="Clear the filter" kind="quiet" onPress={() => { setF(NONE); setPage(1); }} /></> : null}</>} />
      <Sheet open={sheet === 'filter'} onClose={() => setSheet(null)} title="Filter payments">
        <Choice value={draft.status} options={FILTERS} onChange={(v) => setDraft({ ...draft, status: v })} />
        {cats.length ? <PickField label="Category" value={draft.category} options={[['', 'Any category'], ...cats.map((x) => [x, x] as [string, string])]} onChange={(v) => setDraft({ ...draft, category: v })} /> : null}
        <DateField label="From" value={draft.from} onChange={(v) => setDraft({ ...draft, from: v })} />
        <DateField label="To" value={draft.to} onChange={(v) => setDraft({ ...draft, to: v })} />
        <Button title="Show these payments" onPress={() => { setF(draft); setPage(1); setSheet(null); }} />
        <Button title="Clear" kind="quiet" onPress={() => { setF(NONE); setPage(1); setSheet(null); }} />
      </Sheet>
      <Sheet open={sheet === 'statement'} onClose={() => setSheet(null)} title="Statement">
        <P>Choose a month. You get a file you can save, print or send.</P>
        <PickField label="Month" value={month} options={MONTHS(12).map((m) => [m, monthName(m)] as [string, string])} onChange={setMonth} />
        <Choice value={fmt} options={[['pdf', 'PDF'], ['csv', 'CSV for a spreadsheet']]} onChange={setFmt} />
        <Button title="Get the statement" busy={busy} onPress={() => run(async () => { const r = await acct.statement(month, fmt); if (!r.ok) return r; const bad = await shareFile(r.data); return bad ? { ok: false as const, code: 'refused' as const, error: bad } : { ok: true as const, data: { say: 'Statement ready.' } }; })} />
        {note}
      </Sheet>
    </>
  );
}
