import Link from 'next/link';
import { ActionForm } from '@/components/client';
import { Do, Head, Table, Tabs, Tiles, when } from '@/features/portal/ui';
import { F, day, longDay } from '@/features/growth/fields';
import { torontoToday } from '@/features/growth/holidays';
import { createApiKey } from '@/server/actions/growth';
import { getSession, read } from '@/lib/server/session';

// White-label licensing of the concierge (REQ-081): each licensee's brand, plan, API keys, monthly invoices, and buyers to look at.
const P = '/admin/licensing';
interface Biz { id: string; slug: string; name: string; status: string; brand_name: string | null; logo_url: string | null; brand_color: string | null; sending_domain: string | null; sending_verified: boolean; from_local: string | null; white_label: boolean; licence_fee: number | null; licence_token: string | null; licence_network: string | null; billing_email: string | null;
  keys: Array<{ id: string; prefix: string; label: string; created_at: string; last_used_at: string | null; revoked_at: string | null }> }
interface Inv { id: string; number: string; business: string; period: string; amount: number; pay_amount: string; token: string; network: string; status: string; issued_at: string; due_at: string | null; paid_at: string | null; txid: string | null }
interface D { businesses: Biz[]; invoices: Inv[]; routes: string[] }
interface Risk { id: string; email: string | null; status: string; is_test: boolean; mismatched: number; expired: number; cancelled: number; hidden_reviews: number; score: number }
const B = (tone: string, text: string) => <span className={`badge badge--${tone}`}>{text}</span>;
export default async function Page({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const sp = await searchParams, view = ['licensees', 'invoices', 'risk'].includes(sp.view ?? '') ? sp.view! : 'licensees';
  const [d, risk, s] = await Promise.all([read<D>('admin', 'licensees'), read<Risk[]>('staff', 'risk'), getSession()]);
  const open = d.invoices.filter((i) => i.status === 'open'), late = open.filter((i) => i.due_at && day(i.due_at) < torontoToday());
  return (<>
    <Head title="Licensing" purpose="The businesses that run the concierge under their own name." more="Each has its brand, plan, API keys, monthly invoices and buyers to look at. Businesses and their members are added on the Concierge page." />
    <Tiles items={[{ k: 'Active licensees', v: d.businesses.filter((b) => b.status === 'active').length }, { k: 'On the white-label plan', v: d.businesses.filter((b) => b.white_label).length }, { k: 'Open invoices', v: open.length, href: `${P}?view=invoices` }, { k: 'Late invoices', v: late.length, href: `${P}?view=invoices`, warn: late.length > 0 }]} />
    <Tabs base={P} name="view" value={view} options={[['licensees', 'Licensees'], ['invoices', 'Invoices'], ['risk', `Buyers to look at (${risk.length})`]]} />
    {view === 'licensees' && <>
      {!d.businesses.length && <p className="empty">No businesses yet. <Link href="/admin/concierge">Add the first one on the Concierge page</Link>.</p>}
      {d.businesses.map((b) => { const k = b.id.slice(0, 8), live = b.keys.filter((x) => !x.revoked_at); return (<section className="panel" key={b.id}><h2>{b.name} {B(b.status === 'active' ? 'ok' : 'off', b.status)}</h2>
        <ul className="facts-line"><li>Plan: <b>{b.white_label ? 'white label' : 'standard'}</b></li><li>Fee: <b>{b.licence_fee ? `${b.licence_fee} ${b.licence_token ?? ''} a month on ${b.licence_network ?? 'no network'}` : 'none set'}</b></li><li>Shown as <b>{b.brand_name ?? b.name}</b> {b.brand_color && <span className="swatch" style={{ background: b.brand_color }} role="img" aria-label={`Colour ${b.brand_color}`} />}</li>
          <li>Emails from <b>{b.sending_domain && b.sending_verified && b.white_label ? `${b.from_local ?? 'hello'}@${b.sending_domain}` : 'our own address'}</b></li><li>Active keys: <b>{live.length}</b></li></ul>
        {b.sending_domain && <div className="row"><span>{b.sending_domain}</span>{B(b.sending_verified ? 'ok' : 'queued', b.sending_verified ? 'domain verified' : 'domain not verified')}
          {s?.role === 'super_admin' ? <Do tier="super" name="licensee_domain_verify" path={P} set={{ id: b.id, verified: !b.sending_verified }} submit={b.sending_verified ? 'Take the verified mark off' : 'Mark as verified'} done="Saved." /> : <span className="hint">The owner marks it once the domain is verified with the email service.</span>}</div>}
        <details><summary>Brand and plan</summary><Do tier="admin" name="licensee_save" path={P} set={{ id: b.id }} submit="Save" done="Saved." inline={false}><div className="gf">
          <F id={`l1-${k}`} label="Name people see"><input className="input" name="brand_name" defaultValue={b.brand_name ?? ''} maxLength={80} /></F><F id={`l2-${k}`} label="Logo address (https)"><input className="input" name="logo_url" type="url" inputMode="url" placeholder="https://" defaultValue={b.logo_url ?? ''} maxLength={300} /></F><F id={`l3-${k}`} label="Colour, such as #0055aa"><input className="input" name="brand_color" defaultValue={b.brand_color ?? ''} pattern="#[0-9A-Fa-f]{6}" /></F>
          <F id={`l4-${k}`} label="Email domain"><input className="input" name="sending_domain" defaultValue={b.sending_domain ?? ''} maxLength={120} /></F><F id={`l5-${k}`} label="Before the @"><input className="input" name="from_local" defaultValue={b.from_local ?? 'hello'} pattern="[a-z0-9._\-]{1,40}" /></F><F id={`l6-${k}`} label="Invoices go to"><input className="input" name="billing_email" type="email" defaultValue={b.billing_email ?? ''} maxLength={200} /></F>
          <F id={`l7-${k}`} label="Monthly fee (empty: none)"><input className="input" name="licence_fee" inputMode="decimal" defaultValue={b.licence_fee ?? ''} /></F><F id={`l8-${k}`} label="Paid in"><select className="input" name="licence_route" defaultValue={b.licence_token ? `${b.licence_token}/${b.licence_network}` : ''}><option value="">Choose</option>{d.routes.map((r) => <option key={r} value={r}>{r.replace('/', ' on ')}</option>)}</select></F>
          <label className="check wide"><input type="checkbox" name="b:white_label" defaultChecked={b.white_label} /> White-label plan (their own name on the widget and emails)</label></div></Do></details>
        <details><summary>API keys ({live.length})</summary>
          <Table rows={b.keys} rowKey={(x) => x.id} empty="No keys yet." cols={[{ label: 'Key', cell: (x) => <span className="mono">{x.prefix}...</span> }, { label: 'For', cell: (x) => <span className="cell-text">{x.label}</span> }, { label: 'Made', cell: (x) => when(x.created_at) }, { label: 'Last used', cell: (x) => (x.last_used_at ? when(x.last_used_at) : 'not yet') }, { label: 'State', cell: (x) => (x.revoked_at ? B('off', 'switched off') : <Do tier="admin" name="api_key_revoke" path={P} set={{ id: x.id }} submit="Switch off" done="Switched off." />) }]} />
          <ActionForm action={createApiKey} submit="Make a key" className="stack" small><input type="hidden" name="business_id" value={b.id} /><F id={`lk-${k}`} label="What the key is for"><input className="input" name="label" required maxLength={60} placeholder="Their website" /></F></ActionForm></details></section>); })}
    </>}
    {view === 'invoices' && <><p className="hint">Made once a month for every active licensee with a fee, and emailed to its billing address and members. A payment is matched by its exact amount.</p>
      <Table rows={d.invoices} rowKey={(i) => i.id} empty="No licence invoices yet." cols={[{ label: 'Number', cell: (i) => <span className="num">{i.number}</span> }, { label: 'Licensee', cell: (i) => <span className="cell-text">{i.business}</span> }, { label: 'Month', cell: (i) => <span className="num">{String(i.period).slice(0, 7)}</span> }, { label: 'Amount', cell: (i) => <span className="num">{i.pay_amount} {i.token} on {i.network}</span> },
        { label: 'State', cell: (i) => (i.status === 'paid' ? B('ok', 'paid') : i.status === 'open' ? (late.includes(i) ? B('failed', 'late') : B('queued', 'open')) : B('off', i.status)) }, { label: 'Due', cell: (i) => <span className="num">{longDay(day(i.due_at))}</span> }, { label: 'Paid', cell: (i) => when(i.paid_at) }, { label: '', cell: (i) => (i.status === 'open' ? <Do tier="admin" name="licence_invoice_void" path={`${P}?view=invoices`} set={{ id: i.id }} submit="Cancel it" done="Cancelled." /> : '') }]} /></>}
    {view === 'risk' && <><p className="hint">Buyers with several payments that did not match, expired or cancelled orders, or hidden reviews in 90 days. It is a reason to look, not a verdict.</p>
      <Table rows={risk} rowKey={(r) => r.id} empty="Nobody to look at." cols={[{ label: 'Cardholder', cell: (r) => <Link className="cell-text" href={`/staff/cardholders/${r.id}`}>{r.email ?? 'Telegram account'}</Link> }, { label: 'Points', cell: (r) => <span className="num">{r.score}</span> }, { label: 'Payments that did not match', cell: (r) => r.mismatched }, { label: 'Expired', cell: (r) => r.expired }, { label: 'Cancelled', cell: (r) => r.cancelled }, { label: 'Hidden reviews', cell: (r) => r.hidden_reviews }]} /></>}
  </>);
}
