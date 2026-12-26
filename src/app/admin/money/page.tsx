import { Badge, Do, Head, Rows, Table, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

interface M { tax_rules: Array<{ region: string; label: string; rate_pct: string; included: boolean; active: boolean }>; businesses: Array<{ id: string; name: string; tax_region: string | null }>;
  promos: Array<{ code: string; pct: string; used: number; max_uses: number | null; expires_at: string | null; active: boolean; business: string | null }>;
  invoices: Array<{ id: string; number: string; issued_at: string; seller: string; buyer: string; description: string; total: string; token: string; tax_amount: string; discount: string }> }
const P = '/admin/money';
export default async function Page() {
  const m = await read<M>('admin', 'money');
  return (<>
    <Head title="Tax, codes and invoices" purpose="Tax rules by region, promo codes and every invoice issued." more="No rate ships with the site: each rule and code is entered here. Ask your accountant which rule applies before adding one." topics={['concierge']} />
    <section className="panel"><h2>Tax rules</h2><p className="hint">A rule applies to quotes of businesses set to its region. Added on top of the price, or marked as already included in it.</p>
      <Do tier="admin" name="tax_save" path={P} submit="Save rule"><label className="fl"><span>Region code</span><input className="input" name="region" placeholder="Region, like GB or CA-ON" required pattern="[A-Za-z]{2}(-[A-Za-z0-9]{1,3})?" /></label>
        <label className="fl"><span>Name on the invoice</span><input className="input" name="label" required maxLength={40} /></label><label className="fl"><span>Rate in percent</span><input className="input" name="n:rate_pct" type="number" step="0.001" min="0" max="50" required /></label>
        <label className="fl"><span>Added or included</span><select className="input" name="b:included"><option value="false">Added on top</option><option value="true">Included in the price</option></select></label></Do>
      <Rows id="tax-rules">{m.tax_rules.map((t) => <li key={t.region} className="row">{t.region}: {t.label} {Number(t.rate_pct)}% {t.included ? 'included' : 'added'} <Badge status={t.active ? 'active' : 'off'} /><Do tier="admin" name="tax_save" path={P} set={{ region: t.region, remove: true }} submit="Remove" confirm="New orders from this region are charged without this rule." /></li>)}</Rows>
      <h3>Region of each business</h3>
      {m.businesses.map((b) => <Do key={b.id} tier="admin" name="business_tax_set" path={P} set={{ id: b.id }} submit="Save"><label className="label" htmlFor={`tr-${b.id}`}>{b.name}</label><input className="input" id={`tr-${b.id}`} name="tax_region" defaultValue={b.tax_region ?? ''} placeholder="none" /></Do>)}</section>
    <section className="panel"><h2>Promo codes</h2><p className="hint">A cardholder adds a code to a request before the business sends its price. The percent comes off that price. Up to 90 percent.</p>
      <Do tier="admin" name="promo_save" path={P} submit="Add code"><label className="fl"><span>Code</span><input className="input" name="code" placeholder="CODE" required pattern="[A-Za-z0-9]{4,20}" /></label><label className="fl"><span>Percent off</span><input className="input" name="n:pct" placeholder="% off" type="number" step="0.01" min="0.01" max="90" required /></label>
        <label className="fl"><span>Uses (empty for no limit)</span><input className="input" name="max_uses" placeholder="Uses" type="number" min="1" /></label><label className="fl"><span>Last day (empty for none)</span><input className="input" name="expires_at" type="date" /></label>
        <label className="fl"><span>Business</span><select className="input" name="business_id"><option value="">Every business</option>{m.businesses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label></Do>
      <Table rows={m.promos} rowKey={(k) => k.code} empty="No codes yet." cols={[{ label: 'Code', cell: (k) => <span className="mono">{k.code}</span> }, { label: 'Off', cell: (k) => `${Number(k.pct)}%` }, { label: 'Used', cell: (k) => `${k.used}${k.max_uses ? ` of ${k.max_uses}` : ''}` },
        { label: 'Until', cell: (k) => when(k.expires_at) || 'no end' }, { label: 'For', cell: (k) => k.business ?? 'every business' },
        { label: 'Action', cell: (k) => <Do tier="admin" name="promo_save" path={P} set={{ code: k.code, active: !k.active }} submit={k.active ? 'Switch off' : 'Switch on'} /> }]} /></section>
    <h2>Invoices</h2>
    <Table rows={m.invoices} rowKey={(i) => i.id} empty="An invoice is issued when a concierge order is paid." cols={[{ label: 'Number', cell: (i) => i.number }, { label: 'Date', cell: (i) => when(i.issued_at) }, { label: 'Seller', cell: (i) => i.seller }, { label: 'Buyer', cell: (i) => i.buyer },
      { label: 'For', cell: (i) => i.description }, { label: 'Discount', cell: (i) => (Number(i.discount) > 0 ? Number(i.discount).toFixed(2) : '') }, { label: 'Tax', cell: (i) => (Number(i.tax_amount) > 0 ? Number(i.tax_amount).toFixed(2) : '') }, { label: 'Total', cell: (i) => `${Number(i.total).toFixed(2)} ${i.token}` }]} />
  </>);
}
