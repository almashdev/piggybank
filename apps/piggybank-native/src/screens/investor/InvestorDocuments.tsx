import { Page, Section } from '../admin/kit';
import { OpenDoc, type Library } from './docs';
import { Gate, inv } from './state';

// Documents: the business plan, the financial forecast, the pitch deck and the feature decks, at their latest version.
function Docs() {
  return <Page load={async () => { const r = await inv<{ library: Library }>('/investor/home'); return r.ok ? { ok: true as const, data: r.data.library } : r; }} empty={{ title: 'No documents yet' }} blocks={(lib) => [
    { id: 'intro', node: <Section title="Documents" hint="The business plan, the financial forecast, the pitch deck and the feature decks, at their latest version. A PDF opens through a private link that works for 5 minutes." /> },
    ...lib.kinds.filter((k) => k.items.some((i) => !i.archived)).map((k) => ({ id: k.key, find: `${k.label} ${k.items.map((i) => i.title).join(' ')}`, node: <Section title={k.label}>{k.items.filter((i) => !i.archived).map((i) => <OpenDoc key={i.id} item={i} />)}</Section> }))]} />;
}
export function InvestorDocuments() { return <Gate><Docs /></Gate>; }
