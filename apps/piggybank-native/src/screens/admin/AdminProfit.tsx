import { useState } from 'react';
import { Button, Field, P, Row } from '../../ui/ui';
import { DateField, PickField } from '../../ui/pickers';
import { monthName, niceDate } from '../../dates';
import { useNav } from '../../nav';
import { money } from '../../admin-form';
import { Page, Section, Tiles, rd } from './kit';

// Profit (the site's /admin/profit): what the card earns and costs, in total, for each cardholder and by the month people joined, from
// the rows of the card ledger only. What is not recorded is named, never estimated.
interface D { from: string | null; to: string; total: { holders: number; revenue: number; cost: number; profit: number; concierge: number; losing: number }; parts: Record<string, number>;
  rows: Array<{ id: string; who: string; joined: string; topped: number; spent: number; revenue: number; cost: number; profit: number }>; cohorts: Array<{ month: string; signed_up: number; topped_up: number; profit: number; by_month: Array<number | null> | null }>;
  books: { net_cents: number; currency: string }; points_owed_cents: number }
const PARTS: Array<[string, string]> = [['fees', 'Card fees'], ['tiers', 'Paid tiers'], ['rewards', 'Rewards paid out'], ['referrals', 'Referral rewards'], ['adjust', 'Corrections by staff']];
const SORTS: Array<[string, string]> = [['profit', 'Highest profit'], ['loss', 'Biggest loss'], ['revenue', 'Most income'], ['cost', 'Most cost'], ['topped', 'Most topped up']];
const usd = (c: number) => money(c, 'USD');
const margin = (r: number, p: number) => (r > 0 ? `${((p / r) * 100).toFixed(1)}%` : 'no income yet');

export function AdminProfit() {
  const { push } = useNav();
  const [from, setFrom] = useState<string | null>(null), [to, setTo] = useState<string | null>(null), [sort, setSort] = useState('profit'), [q, setQ] = useState('');
  const [asked, setAsked] = useState({ from: '', to: '', sort: 'profit', q: '' });
  return <Page deps={[asked]} load={() => rd<D>('profit', { ...asked, q: asked.q.trim().slice(0, 80) })} blocks={(d) => {
    const show = (s = sort) => setAsked({ from: from ?? d.from?.slice(0, 10) ?? '', to: to ?? d.to.slice(0, 10), sort: s, q });
    return [
      { id: 'intro', node: <Section title="Profit" hint="What the card earns and costs, in total and for each cardholder. It comes from the entries of the card ledger. Test accounts are left out.">
        <DateField label="From (empty: the start)" value={from ?? d.from?.slice(0, 10) ?? ''} onChange={setFrom} />
        <DateField label="To" value={to ?? d.to.slice(0, 10)} onChange={setTo} />
        <PickField label="Order" value={sort} options={SORTS} onChange={setSort} />
        <Field label="Find a cardholder" value={q} onChangeText={setQ} autoCapitalize="none" autoCorrect={false} returnKeyType="search" onSubmitEditing={() => show()} />
        <Button title="Show" onPress={() => show()} /></Section> },
      { id: 'tiles', node: <Tiles items={[{ k: 'Income', v: usd(d.total.revenue) }, { k: 'Costs', v: usd(d.total.cost) }, { k: 'Profit', v: usd(d.total.profit), warn: d.total.profit < 0 }, { k: 'Margin', v: margin(d.total.revenue, d.total.profit) }]} /> },
      { id: 'people', node: <P>{`People with card money: ${d.total.holders}. Cost more than they bring: ${d.total.losing}.`}</P> },
      { id: 'parts', node: <Section title="What it is made of" hint="Not recorded yet, so not in these numbers: the card network's share of each purchase, and the cost of delivering a concierge order. That is why concierge sales stand apart.">
        {PARTS.map(([k, l]) => <Row key={k} title={l} trailing={usd(d.parts[k] ?? 0)} />)}
        <Row title="Concierge paid from the card balance" detail="Not counted in the profit." trailing={usd(d.total.concierge)} />
        <Row title="Rewards points still to be used" detail="Not counted in the profit." trailing={usd(d.points_owed_cents)} />
        <P>{`The whole company in the books, all costs included: ${money(d.books.net_cents, d.books.currency)}.`}</P>
        <Button title="See profit and loss" kind="quiet" onPress={() => push('AdminAccounting', { view: 'pl' })} /></Section> },
      { id: 'holders', node: <Section title="By cardholder" hint={d.rows.length ? (d.rows.length === 100 ? 'The first 100 are shown. Use Find a cardholder for others.' : undefined) : asked.q ? 'No cardholder matches.' : 'No card money in this time yet.'} /> },
      ...d.rows.map((r) => ({ id: r.id, find: r.who, node: <Row title={r.who} detail={`Joined ${niceDate(r.joined)}. Topped up ${usd(r.topped)}. Spent ${usd(r.spent)}. Income ${usd(r.revenue)}. Costs ${usd(r.cost)}${r.revenue > 0 ? `. Margin ${margin(r.revenue, r.profit)}` : ''}`}
        trailing={usd(r.profit)} state={r.profit < 0 ? 'Loss' : 'Profit'} tone={r.profit < 0 ? 'warn' : undefined} lines={8} onPress={() => push('StaffCardholdersItem', { id: r.id })} /> })),
      { id: 'months', node: <Section title="By the month people joined" hint={d.cohorts.length ? 'Profit so far from everybody who joined in a month, at the end of each month after it. All time, whatever dates are chosen above.' : 'Nobody has joined yet.'} /> },
      ...d.cohorts.map((c) => ({ id: c.month, find: monthName(c.month), node: <Row title={monthName(c.month)} detail={[`${c.signed_up} ${c.signed_up === 1 ? 'person' : 'people'}, ${c.topped_up} topped up`, ...(c.by_month ?? []).slice(0, 6).flatMap((v, i) => (v === null ? [] : [`${i === 0 ? 'First month' : `Month ${i + 1}`} ${usd(v)}`]))].join('. ')} trailing={usd(c.profit)} state="Profit so far" /> }))];
  }} />;
}
