import { stop } from '@almash/kit/time';
import Link from 'next/link';
import '@/styles/comms.css';
import { isoDay } from '@almash/kit/time';
import { AttestationForm } from '@/features/transparency/client';
import { monthName, usdCents } from '@/features/site/status';
import { Do, Head, Table, Tiles, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

export const metadata = { title: 'Transparency' };
interface A { month: string; balances_cents: number; points_cents: number; held_cents: number; attested_by: string; note: string | null; has_file: boolean; published_at: string }
interface D { attestations: A[]; last: { at: string; balances_cents: number; points_cents: number; held_cents: number | null } | null; issuer_mode: string; notice_days: number; channel: string | null; subscribers: number;
  coming: Array<{ id: number; what: string; old: string | null; new: string | null; effective_at: string; announced: boolean; cancel: boolean }> }
const PATH = '/admin/transparency';
const dollars = (c: number | null | undefined) => (c === null || c === undefined ? '' : (c / 100).toFixed(2));

export default async function Page() {
  const d = await read<D>('admin', 'transparency');
  const last = new Date(Date.parse(`${isoDay().slice(0, 7)}-01T00:00:00Z`) - 86_400_000).toISOString().slice(0, 7);   // the month before this one in Toronto
  const field = (id: string, label: string, name: string, value: string, hint?: string) => <div className="field"><label className="label" htmlFor={id}>{label}</label><input className="input" id={id} name={name} type="number" min={0} step="0.01" inputMode="decimal" defaultValue={value} required />{hint && <p className="hint">{hint}</p>}</div>;
  return (<>
    <Head title="Transparency" purpose="The monthly balance statement, changes of terms ahead, and who gets status updates."><p><Link href="/transparency">Open the public page</Link></p></Head>
    <div className="tiles--pairs"><Tiles items={[{ k: 'Published', v: d.attestations.length }, { k: 'Changes ahead', v: d.coming.length }, { k: 'Status emails', v: d.subscribers }, { k: 'Telegram channel', v: d.channel ? `@${d.channel}` : 'Not set', warn: !d.channel }]} /></div>
    {!d.channel && <p className="hint">To post incidents to a public channel, make the bot an admin of it and set TELEGRAM_CHANNEL_ID on the server. The public page names the channel only when that works.</p>}
    <section className="panel"><h2>Publish a month</h2>
      <p className="hint">The amounts and the document go on the public page at once. Saving the same month again replaces it.{d.issuer_mode !== 'live' ? ' The card service is not live, so the last count below is test data.' : ''}</p>
      <AttestationForm>
        <div className="field"><label className="label" htmlFor="at-month">Month</label><input className="input" id="at-month" name="month" type="month" defaultValue={last} max={last} required /></div>
        {field('at-bal', 'Cardholder balances (USD)', 'balances_usd', dollars(d.last?.balances_cents), d.last ? `Filled in from the daily count of ${stop(when(d.last.at))} Use the last day of the month.` : undefined)}
        {field('at-pts', 'Points owed (USD)', 'points_usd', dollars(d.last?.points_cents))}
        {field('at-held', 'Held for cardholders (USD)', 'held_usd', dollars(d.last?.held_cents), 'The card issuer program account and our wallets together.')}
        <div className="field"><label className="label" htmlFor="at-by">Who checked the numbers</label><input className="input" id="at-by" name="attested_by" required maxLength={120} placeholder="PiggyBank finance, or the outside accountant" /></div>
        <div className="field"><label className="label" htmlFor="at-note">Note (public, optional)</label><textarea className="input" id="at-note" name="note" maxLength={600} /></div>
        <div className="field"><label className="label" htmlFor="at-file">Document (PDF, up to 10 MB, optional)</label><input className="input" id="at-file" name="file" type="file" accept="application/pdf" /></div>
      </AttestationForm></section>
    <h2>Published</h2>
    <Table rows={d.attestations} rowKey={(a) => a.month} empty="No month is published yet. The public page says so." cols={[{ label: 'Month', cell: (a) => monthName(a.month) }, { label: 'Balances', cell: (a) => usdCents(a.balances_cents) }, { label: 'Points', cell: (a) => usdCents(a.points_cents) },
      { label: 'Held', cell: (a) => usdCents(a.held_cents) }, { label: 'Checked by', cell: (a) => a.attested_by }, { label: 'Document', cell: (a) => (a.has_file ? <a href={`/transparency/statement/${a.month.slice(0, 7)}`}>Download</a> : 'None') }, { label: 'Published', cell: (a) => when(a.published_at) }]} />
    <h2 style={{ marginTop: 32 }}>Changes of terms ahead</h2>
    <p className="hint">A change of points, fees or tiers that is worse for cardholders waits {d.notice_days} days. Everyone is told by email, bot and in their account, and it starts by itself.</p>
    <Table rows={d.coming} rowKey={(c) => String(c.id)} empty="No change is waiting." cols={[{ label: 'Change', cell: (c) => <>{c.what}{c.old && c.new ? `: ${c.old} to ${c.new}` : ''}</> }, { label: 'Starts', cell: (c) => when(c.effective_at) }, { label: 'Cardholders told', cell: (c) => (c.announced ? 'Yes' : 'Going out') },
      { label: 'Cancel', cell: (c) => (c.cancel ? <Do tier="admin" name="terms_cancel" path={PATH} set={{ id: c.id }} submit="Cancel the change" done="Cancelled. The old value stays." /> : 'In Cards, Tiers') }]} />
  </>);
}
