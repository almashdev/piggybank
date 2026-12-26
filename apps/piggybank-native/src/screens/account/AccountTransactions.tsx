import { useState } from 'react';
import { Button, Dot, Field, P, Row, Sheet } from '../../ui/ui';
import { DateField, PickField } from '../../ui/pickers';
import { useTheme } from '../../ui/theme';
import { acct } from '../../account-api';
import { ListScreen, useLoad } from '../../load';
import { useNav } from '../../nav';
import { shareFile } from '../../share';
import { useReadOnly } from '../../ui/readonly';
import { MONTHS, day, label, pts, spendChange, statementChoices, txState, usd, type Cards, type Spend } from '../../account';
import { monthName } from '../../dates';
import { PAY_WORD } from '../../words';
import { Choice, Embed, Hint, Section, useRun } from './parts';

// Payments: this month's spend, then every payment by day. Search, filters and the statement stand above the list.
const FILTERS: Array<[string, string]> = [['', 'All'], ...['pending', 'settled', 'declined', 'reversed'].map((s) => [s, PAY_WORD[s]!] as [string, string])];
const NONE = { q: '', status: '', category: '', card: '', from: '', to: '' };
function SpendBox() {
  const nav = useNav();
  return (
    <Embed load={() => acct.spend()}>
      {(s: Spend) => (
        <Section title={`This month: ${usd(s.total_cents)}`}>
          <Hint>{`${s.previous_cents ? `${spendChange(s.total_cents, s.previous_cents)}.` : 'Nothing spent last month.'} Fees paid this year: ${usd(s.fees_year_cents)}, only the funding fee.`}</Hint>
          <Row title="Spending by month" detail="Kinds of shop, and where the most went" lead={<Dot icon="chart" />} onPress={() => nav.push('AccountSpending')} />
          <Row title="Subscriptions" detail="What repeats, what is due, block or allow" lead={<Dot icon="refresh" />} onPress={() => nav.push('AccountSubscriptions')} />
        </Section>
      )}
    </Embed>
  );
}
export function AccountTransactions(first: Partial<typeof NONE>) {
  const nav = useNav();
  const { c } = useTheme();
  const [f, setF] = useState<typeof NONE>({ ...NONE, ...first });
  const [draft, setDraft] = useState(NONE);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [cats, setCats] = useState<string[]>([]);
  const [sheet, setSheet] = useState<null | 'filter' | 'statement'>(null), ro = useReadOnly();
  const [month, setMonth] = useState(MONTHS(1)[0]!);
  const [fmt, setFmt] = useState<'csv' | 'pdf'>('pdf');
  const since = useLoad(async () => ({ ok: true as const, data: sheet === 'statement' ? await acct.since() : null }), [sheet]);
  // the names of the cards, only once the filter is open or a card is in it
  const named = sheet === 'filter' || !!f.card;
  const cards = useLoad<Cards | null>(async () => (named ? acct.cards() : { ok: true as const, data: null }), [named]).data?.cards ?? [];
  const { busy, run, note } = useRun();
  const plain = page === 1 && Object.values(f).every((v) => !v);
  const extra = [f.q && `"${f.q}"`, f.card && (cards.find((x) => x.id === f.card)?.label ?? 'one card'), f.category, f.from && `from ${f.from}`, f.to && `to ${f.to}`].filter(Boolean).join(', ');
  const more = total > page * 50;
  return (
    <>
      <ListScreen keep={plain ? 'txs' : undefined}
        load={async () => { const r = await acct.txs({ ...f, page }); if (r.ok) { setTotal(r.data.total ?? 0); setCats(r.data.categories ?? []); } return r; }}
        deps={[f, page]}
        rows={(d) => [...(d.rows ?? []).map((t) => { const s = txState(t); return { id: t.id, group: day(t.at), title: t.merchant, lead: <Dot letter={t.merchant} tone={s.tone === 'bad' ? c.bad : undefined} />, detail: [t.decline?.reason ?? t.category, t.card, t.points ? `${pts(t.points)} ${t.points === 1 ? 'point' : 'points'}` : ''].filter(Boolean).join(' · '), trailing: usd(t.amount_cents), state: s.text, tone: s.tone, onPress: () => nav.push('AccountTransactionsItem', { id: t.id }) }; }),
          ...(more ? [{ id: 'older', title: 'Older payments', detail: `Page ${page} of ${Math.ceil(total / 50)}`, onPress: () => setPage(page + 1) }] : []), ...(page > 1 ? [{ id: 'newer', title: 'Newer payments', onPress: () => setPage(page - 1) }] : [])]}
        empty={plain ? { title: 'No payments yet', body: 'Your first payment shows up here in seconds.' } : { title: 'No payments match', body: 'Change or clear the filter.' }}
        actions={[{ id: 'filter', label: extra ? 'Filter: on' : 'Filter' }, ...(ro ? [] : [{ id: 'statement', label: 'Statement' }]), { id: 'topup', label: 'Top up' }]}
        onAction={(id) => { if (id === 'topup') nav.push('AccountTopup'); else { setDraft(f); setSheet(id === 'filter' ? 'filter' : 'statement'); } }}
        header={<><SpendBox /><Choice value={f.status} options={FILTERS} onChange={(status) => { setF({ ...f, status }); setPage(1); }} />
          {extra || f.status ? <><Hint>{`Showing ${[f.status && (PAY_WORD[f.status] ?? label(f.status)), extra].filter(Boolean).join(', ')}.`}</Hint><Button title="Show all" kind="quiet" onPress={() => { setF(NONE); setPage(1); }} /></> : null}</>} />
      <Sheet open={sheet === 'filter'} onClose={() => setSheet(null)} title="Filter payments">
        <Field label="Shop" value={draft.q} onChangeText={(v) => setDraft({ ...draft, q: v })} maxLength={60} autoCorrect={false} returnKeyType="search" placeholder="Part of its name" />
        <Choice value={draft.status} options={FILTERS} onChange={(v) => setDraft({ ...draft, status: v })} />
        {cats.length ? <PickField label="Kind of shop" value={draft.category} options={[['', 'All'], ...cats.map((x) => [x, x] as [string, string])]} onChange={(v) => setDraft({ ...draft, category: v })} /> : null}
        {cards.length ? <PickField label="Card" value={draft.card} options={[['', 'All'], ...cards.map((x) => [x.id, x.label] as [string, string])]} onChange={(v) => setDraft({ ...draft, card: v })} /> : null}
        <DateField label="From" value={draft.from} onChange={(v) => setDraft({ ...draft, from: v })} />
        <DateField label="To" value={draft.to} onChange={(v) => setDraft({ ...draft, to: v })} />
        <Button title="Show these payments" onPress={() => { setF(draft); setPage(1); setSheet(null); }} />
        <Button title="Clear" kind="quiet" onPress={() => { setF(NONE); setPage(1); setSheet(null); }} />
      </Sheet>
      <Sheet open={sheet === 'statement'} onClose={() => setSheet(null)} title="Statement">
        <P>Payments, top-ups, fees and points for any month, or a whole year for your books. You get a file you can save, print or send.</P>
        <PickField label="Month or year" value={month} options={statementChoices(since.data).map((m) => [m, m.length === 4 ? `The whole of ${m}` : monthName(m)] as [string, string])} onChange={setMonth} />
        <Choice value={fmt} options={[['pdf', 'PDF'], ['csv', 'CSV for a spreadsheet']]} onChange={setFmt} />
        <Button title="Get the statement" busy={busy} onPress={() => run(async () => { const r = await acct.statement(month, fmt); if (!r.ok) return r; const bad = await shareFile(r.data); return bad ? { ok: false as const, code: 'refused' as const, error: bad } : { ok: true as const, data: { say: 'Statement ready.' } }; })} />
        {note}
      </Sheet>
    </>
  );
}
