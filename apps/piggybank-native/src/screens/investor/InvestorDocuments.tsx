import { Page, Section } from '../admin/kit';
import { OpenDoc, ReadHere, type Library, type Reading } from './docs';
import { Gate, inv } from './state';

// Documents: the uploaded files at their latest version, then the documents written on the site, as on the website's page.
function Docs() {
  return <Page load={() => inv<{ library: Library; reading?: Reading[] }>('/investor/home')} empty={{ title: 'No documents yet' }} blocks={({ library, reading }) => {
    const kinds = library.kinds.filter((k) => k.items.some((i) => !i.archived));
    return [
      ...(kinds.length ? [{ id: 'intro', node: <Section title="Files" hint="Each file at its latest version. A PDF opens through a private link that works for 5 minutes." /> }] : []),
      ...kinds.map((k) => ({ id: k.key, find: `${k.label} ${k.items.map((i) => i.title).join(' ')}`, node: <Section title={k.label}>{k.items.filter((i) => !i.archived).map((i) => <OpenDoc key={i.id} item={i} />)}</Section> })),
      ...(reading?.length ? [{ id: 'read', find: reading.map((d) => `${d.title} ${d.lead}`).join(' '), node: <ReadHere reading={reading} /> }] : [])];
  }} />;
}
export function InvestorDocuments() { return <Gate><Docs /></Gate>; }
