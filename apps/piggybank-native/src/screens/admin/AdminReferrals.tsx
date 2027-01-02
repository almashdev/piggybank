import { useState } from 'react';
import { P, Row } from '../../ui/ui';
import { siteBase } from '../../session';
import { adminApi } from '../../admin-api';
import { money, partOf, sums, today, when, type FieldDef } from '../../admin-form';
import { niceDate } from '../../dates';
import { DateField } from '../../ui/pickers';
import { FileLink } from '../staff/files';
import { PAID, type Fl } from './BookParts';
import { Act, Fold, Form, Once, Page, Section, Status, rd } from './kit';

interface R { id: string; code: string; name: string; email: string | null; rate_pct: string; status: string; clicks: number; leads: number; accounts: number; orders: number; owed: Record<string, string>; paid: Record<string, string>;
  commissions: Array<{ id: number; at: string; base: string; amount: string; token: string; status: string; /** the transfer it was paid with; absent while an older website answers */ ref?: string | null }> }
const add: FieldDef[] = [{ key: 'name', label: 'Name', required: true }, { key: 'code', label: 'Link code (4 to 20 letters or digits)', required: true }, { key: 'email', label: 'Email (optional)', kind: 'email' }, { key: 'rate_pct', label: 'Rate in percent', kind: 'digits', as: 'n', required: true, min: 0, max: 50 }];
const partner = (p: Record<string, unknown>) => adminApi.post<{ link: string }>('/admin/referrals/partner', p);

/** The private page link is shown once; the share sheet passes it on. */
const Link = ({ link }: { link: string | null }) => (link ? <Once say="Saved. Pass this private page link on yourself; it is shown once:" text={link} share="Share the link" /> : null);
function NewLink({ r }: { r: R }) {
  const [link, setLink] = useState<string | null>(null);
  return <><Act title="New private page link" call={() => partner({ id: r.id, code: r.code })} done="Made." confirm="The old link stops working. Make a new one?" onDone={(d) => setLink((d as { link: string }).link)} /><Link link={link} /></>;
}
/** The amount and the coin as a person reads them. */
const sum = (n: string, token: string) => `${Number(n)} ${token}`;
const VIEWS: Array<[string, string]> = [['partners', 'Partners'], ['payouts', 'Pay the partners']];
export function AdminReferrals({ view: asked }: { view?: string }) {
  const [view, setView] = useState(partOf(VIEWS, asked, 'partners'));
  const filter: Fl = { title: 'View', options: VIEWS, value: view, onChange: setView };
  return view === 'payouts' ? <Payouts filter={filter} /> : <Partners filter={filter} />;
}
// What the partners earned up to a day, paid in one list (0148), as on the website. The system sends no money.
interface Payout { id: string; no: number; partner: string; email: boolean; token: string; n: number; cents: number; paid_on: string | null; ref: string | null }
interface Payouts { until: string; limit_usd: number; owed: Array<{ partner: string; token: string; n: number; cents: number }>; runs: Array<{ id: string; up_to: string; created_at: string; by: string | null; approver: string | null; status: string; rows: Payout[] }> }
const orders = (n: number) => `${n} ${n === 1 ? 'order' : 'orders'}`;
const STATE: Record<string, string> = { waiting: 'waits for a second Admin', open: 'to pay', done: 'done', declined: 'declined', stopped: 'stopped' };
function Payouts({ filter }: { filter: Fl }) {
  const [until, setUntil] = useState(today());
  return <Page filter={filter} deps={[until]} load={() => rd<Payouts>('payouts', { until })} blocks={(d, reload) => [
    { id: 'owed', node: <Section title={`Owed up to ${niceDate(d.until)}`} hint="One statement for each partner and coin. No money is sent by itself: you make each transfer and note it here."><DateField label="Everything earned up to" value={until} onChange={(v) => setUntil(v || today())} />
      {d.owed.map((o) => <Row key={o.partner + o.token} title={o.partner} detail={orders(o.n)} trailing={money(o.cents, o.token)} />)}
      {d.owed.length ? <Act title="Make the list" kind="primary" name="payout_run_make" p={{ until: d.until }} done="Made. Pay each one, then note its transfer." confirm={`Above $${Number(d.limit_usd)} a second Admin approves the list first.`} onDone={reload} /> : <P quiet>Nothing is owed up to this day.</P>}</Section> },
    { id: 'lists', node: <Section title="Payout lists" hint={d.runs.length ? undefined : 'No list yet.'} /> },
    ...d.runs.map((r) => ({ id: r.id, find: `${r.up_to} ${r.rows.map((s) => s.partner).join(' ')}`, node: <Section title={`Up to ${niceDate(r.up_to)}`} hint={`Made by ${r.by ?? 'a former member'}, ${when(r.created_at)}${r.approver ? `. Approved by ${r.approver}` : ''}`}>
      <Status s={STATE[r.status] ?? r.status} />
      {r.status === 'waiting' ? <P quiet>A second Admin approves or declines it under Cards, Approvals.</P> : null}
      {r.rows.map((s) => <Section key={s.id} title={`${s.partner}: ${money(s.cents, s.token)}`} hint={`${orders(s.n)}, statement PS-${String(s.no).padStart(6, '0')}${s.paid_on ? `. Paid ${niceDate(s.paid_on)}, reference ${s.ref}` : ''}`}>
        <FileLink title="Statement (PDF)" load={() => adminApi.post('/admin/payout/file', { id: s.id })} />
        {r.status === 'open' && !s.paid_on && s.cents > 0 ? <Fold title="Mark as paid">{(close) => <><P>{`Send ${money(s.cents, s.token)} to ${s.partner} first, then note the transfer here.${s.email ? ' The partner gets an email with the reference.' : ''}`}</P>
          <Form fields={[{ key: 'ref', label: 'Reference of the transfer', required: true }, { key: 'paid_on', label: 'Paid on', kind: 'date', init: today(), required: true }, { key: 'paid_from', label: 'Paid from', kind: 'select', options: PAID, init: '1100' }]} name="payout_paid" set={{ id: s.id }} submit="Mark as paid" done="Marked as paid." onDone={() => { close(); void reload(); }} /></>}</Fold> : null}</Section>)}
      {r.status === 'open' ? <Act title="Stop this list" name="payout_run_stop" p={{ id: r.id }} confirm="What is not paid is owed again and goes on the next list. What is paid stays." onDone={reload} /> : null}</Section> }))]} />;
}
function Partners({ filter }: { filter: Fl }) {
  const [made, setMade] = useState<string | null>(null);
  return <Page filter={filter} load={() => rd<R[]>('referrals')} empty={{ title: 'No partners yet.' }}
    create={{ title: 'Add a partner', render: (close) => <Form fields={add} call={(p) => partner(p)} submit="Add partner" onDone={(d) => { setMade((d as { link: string }).link); close(); }} /> }}
    blocks={(rows, reload) => [
      { id: 'intro', node: <Section title="Referral partners" hint="People and sites that send visitors through their own link. A partner earns their rate on each paid concierge order of a cardholder they sent. Each partner gets a private page with their numbers; its link is shown once when you add them. Switch the whole programme in Settings, Referrals."><Link link={made} /></Section> },
      ...rows.map((r) => ({ id: r.id, find: `${r.name} ${r.code}`, node: (
        <Section title={r.name} hint={`${siteBase}/r/${r.code}\n${Number(r.rate_pct)}%, ${r.clicks} clicks, ${r.leads} leads, ${r.accounts} accounts, ${r.orders} paid orders, owed ${sums(r.owed)}, paid ${sums(r.paid)}`}>
          <Status s={r.status === 'active' ? 'active' : 'off'} />
          <Form fields={[{ key: 'rate_pct', label: 'Rate in percent', kind: 'digits', as: 'n', init: String(Number(r.rate_pct)), required: true, min: 0, max: 50 }]} name="referral_partner_save" set={{ id: r.id }} submit="Save rate" reset={false} onDone={reload} />
          <Act title={r.status === 'active' ? 'Pause' : 'Open again'} name="referral_partner_save" p={{ id: r.id, status: r.status === 'active' ? 'paused' : 'active' }} onDone={reload} />
          <NewLink r={r} />
          {r.commissions.length ? null : <P quiet>No commission yet.</P>}
          {r.commissions.map((c) => <Section key={c.id} title={`Commission ${sum(c.amount, c.token)}`} hint={`Order value ${sum(c.base, c.token)}, ${when(c.at)}${c.ref ? `. Transfer ${c.ref}` : ''}`}>{c.status === 'owed' ? <Fold title="Mark paid">{(close) => <>
            <P>{`Send ${sum(c.amount, c.token)} to ${r.name} first, then note the transfer here.`}</P>
            <Form fields={[{ key: 'ref', label: 'Transfer reference (4 to 120 characters)', required: true }]} name="referral_commission_paid" set={{ id: c.id }} submit="Mark paid" done="Marked paid." onDone={() => { close(); void reload(); }} /></>}</Fold> : <Status s="paid" />}</Section>)}
        </Section>) }))]} />;
}
