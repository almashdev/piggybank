import { P, Row } from '../../ui/ui';
import { when, type FieldDef } from '../../admin-form';
import { Act, Form, Page, Section, Status, rd } from './kit';

interface M { tax_rules: Array<{ region: string; label: string; rate_pct: string; included: boolean; active: boolean }>; businesses: Array<{ id: string; name: string; tax_region: string | null }>;
  promos: Array<{ code: string; pct: string; used: number; max_uses: number | null; expires_at: string | null; active: boolean; business: string | null }>;
  invoices: Array<{ id: string; number: string; issued_at: string; seller: string; buyer: string; description: string; total: string; token: string; tax_amount: string; discount: string }> }
const tax: FieldDef[] = [{ key: 'region', label: 'Region, like GB or CA-ON', required: true }, { key: 'label', label: 'Name on the invoice', required: true }, { key: 'rate_pct', label: 'Rate in percent', kind: 'digits', as: 'n', required: true, min: 0, max: 50 },
  { key: 'included', label: 'Added or included', kind: 'select', as: 'b', options: [['false', 'Added on top'], ['true', 'Included in the price']], init: 'false' }];
export function AdminMoney() {
  return <Page load={() => rd<M>('money')}
    create={{ title: 'New tax rule', render: (close) => <Form fields={tax} name="tax_save" submit="Save rule" onDone={close} /> }}
    blocks={(m, reload) => {
      const promo: FieldDef[] = [{ key: 'code', label: 'Code (4 to 20 letters or digits)', required: true }, { key: 'pct', label: 'Percent off (up to 90)', kind: 'digits', as: 'n', required: true, min: 0.01, max: 90 }, { key: 'max_uses', label: 'Uses (empty for no limit)', kind: 'digits' },
        { key: 'expires_at', label: 'Last day (empty for none)', kind: 'date' }, { key: 'business_id', label: 'Business', kind: 'select', options: [['', 'Every business'], ...m.businesses.map((b) => [b.id, b.name] as [string, string])], init: '' }];
      return [
        { id: 'intro', node: <Section title="Tax, codes and invoices" hint="Tax rules by region, promo codes and every invoice issued. No rate ships with the site: each rule and code is entered here. Ask your accountant which rule applies before adding one." /> },
        { id: 'tax-h', node: <Section title="Tax rules" hint={`A rule applies to quotes of businesses set to its region. Added on top of the price, or marked as already included in it.${m.tax_rules.length ? '' : ' No rule yet.'}`} /> },
        ...m.tax_rules.map((t) => ({ id: `t-${t.region}`, find: `${t.region} ${t.label}`, node: <Section title={`${t.region}: ${t.label} ${Number(t.rate_pct)}% ${t.included ? 'included' : 'added'}`}><Status s={t.active ? 'active' : 'off'} /><Act title="Remove" name="tax_save" p={{ region: t.region, remove: true }} confirm="New orders from this region are charged without this rule." onDone={reload} /></Section> })),
        ...m.businesses.map((b) => ({ id: `b-${b.id}`, find: b.name, node: <Section title={`Region of ${b.name}`}><Form fields={[{ key: 'tax_region', label: 'Region (none if empty)', init: b.tax_region ?? '' }]} name="business_tax_set" set={{ id: b.id }} submit="Save" reset={false} onDone={reload} /></Section> })),
        { id: 'promo-new', node: <Section title="Add a promo code" hint="A cardholder adds a code to a request before the business sends its price. The percent comes off that price. Up to 90 percent."><Form fields={promo} name="promo_save" submit="Add code" onDone={reload} /></Section> },
        ...(m.promos.length ? [] : [{ id: 'nocodes', node: <P quiet>No codes yet.</P> }]),
        ...m.promos.map((k) => ({ id: `k-${k.code}`, find: k.code, node: <Section title={`${k.code}: ${Number(k.pct)}% off`} hint={`Used ${k.used}${k.max_uses ? ` of ${k.max_uses}` : ''}, until ${when(k.expires_at) || 'no end'}, for ${k.business ?? 'every business'}`}><Status s={k.active ? 'active' : 'off'} /><Act title={k.active ? 'Switch off' : 'Switch on'} name="promo_save" p={{ code: k.code, active: !k.active }} onDone={reload} /></Section> })),
        { id: 'inv-h', node: <Section title="Invoices" hint={m.invoices.length ? undefined : 'An invoice is issued when a concierge order is paid.'} /> },
        ...m.invoices.map((i) => ({ id: `i-${i.id}`, find: `${i.number} ${i.seller} ${i.buyer} ${i.description}`, node: <Row title={`${i.number}: ${i.description}`} detail={`${when(i.issued_at)}, ${i.seller} to ${i.buyer}${Number(i.discount) > 0 ? `, discount ${Number(i.discount).toFixed(2)}` : ''}${Number(i.tax_amount) > 0 ? `, tax ${Number(i.tax_amount).toFixed(2)}` : ''}`} trailing={`${Number(i.total).toFixed(2)} ${i.token}`} /> }))];
    }} />;
}
