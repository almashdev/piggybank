import { Badge, Do, Head, Table, Tiles } from '@/features/portal/ui';
import { SearchConsole, type Gsc } from '@/features/portal/SearchConsole';
import { read } from '@/lib/server/session';

interface Seo {
  coins: Array<{ slug: string; symbol: string; name: string; accepted: boolean }>; pairs: Array<{ coin: string; network: string; accepted: boolean }>;
  wallets: Array<{ slug: string; name: string; kind: string; listed: boolean }>; cards: Array<{ slug: string; name: string; listed: boolean }>;
  facts: Array<{ id: number; subject: string; label: string; value: string; source: string; as_of: string }>; redirects: Array<{ from_path: string; to_path: string; code: number }>;
  pages: Array<{ path: string; facts: number }>; indexable: number; indexnow_waiting: number;
}
const P = '/admin/seo';
export default async function Page({ searchParams }: { searchParams: Promise<{ gsc?: string }> }) {
  const [s, g, q, terms] = await Promise.all([read<Seo>('admin', 'seo'), read<Gsc>('admin', 'gsc'), searchParams, read<Array<{ q: string; n: number; hits: number }>>('admin', 'search_terms')]);
  return (<>
    <Head title="SEO and facts" purpose="Which coins, networks, wallets and cards have pages, and the facts shown on them. A page is public once its terms are on, and indexable once it has enough facts. Enter only numbers the card issuer has confirmed." topics={['seo']} />
    <Tiles items={[{ k: 'Pages in the sitemap', v: s.indexable }, { k: 'Pages passing the fact count', v: s.pages.length }, { k: 'Facts', v: s.facts.length }, { k: 'Waiting for IndexNow', v: s.indexnow_waiting }]} />
    <section className="panel"><h2>Add or update a fact</h2>
      <p className="hint">Subject: own (our fee schedule), coin:usdt, pair:usdt/trc20, wallet:name, topup:usdt/trc20/name. Wording about legality, identity checks or guarantees is refused.</p>
      <Do tier="admin" name="seo_fact_set" path={P} submit="Save fact" inline={false}>
        <div className="row"><input className="input" style={{ maxWidth: 220 }} name="subject" aria-label="Subject" placeholder="pair:usdt/trc20" required /><input className="input" style={{ maxWidth: 220 }} name="label" aria-label="Label" placeholder="Minimum top-up" required maxLength={80} /><input className="input" style={{ maxWidth: 220 }} name="value" aria-label="Value" placeholder="Value" required maxLength={300} /></div>
        <div className="row"><input className="input" style={{ maxWidth: 320 }} name="source" aria-label="Source" placeholder="Issuer fee schedule" required maxLength={200} /><input className="input" style={{ maxWidth: 180 }} name="as_of" type="date" aria-label="Checked on" /></div>
      </Do></section>
    <h2>Facts</h2>
    <Table rows={s.facts} rowKey={(f) => String(f.id)} empty="No facts yet. Until the issuer schedule is entered, the fees page says it is being confirmed." cols={[
      { label: 'Subject', cell: (f) => <span className="mono">{f.subject}</span> }, { label: 'Label', cell: (f) => f.label }, { label: 'Value', cell: (f) => f.value }, { label: 'Source', cell: (f) => `${f.source}, ${f.as_of}` },
      { label: 'Action', cell: (f) => <Do tier="admin" name="seo_fact_delete" path={P} set={{ id: f.id }} submit="Remove" confirm="The public pages stop showing this fact at once." /> }]} />
    <h2>Coins</h2>
    <Table rows={s.coins} rowKey={(c) => c.slug} empty="" cols={[{ label: 'Coin', cell: (c) => `${c.symbol} (${c.name})` }, { label: 'Accepted by the card', cell: (c) => <Badge s={c.accepted ? 'active' : 'off'} /> },
      { label: 'Action', cell: (c) => <Do tier="admin" name="seo_term_set" path={P} set={{ kind: 'coin', slug: c.slug, on: !c.accepted }} submit={c.accepted ? 'Switch off' : 'Switch on'} /> }]} />
    <h2>Coin and network routes</h2>
    <Table rows={s.pairs} rowKey={(x) => `${x.coin}/${x.network}`} empty="" cols={[{ label: 'Route', cell: (x) => `${x.coin.toUpperCase()} on ${x.network}` }, { label: 'Accepted', cell: (x) => <Badge s={x.accepted ? 'active' : 'off'} /> },
      { label: 'Action', cell: (x) => <Do tier="admin" name="seo_term_set" path={P} set={{ kind: 'pair', slug: x.coin, network: x.network, on: !x.accepted }} submit={x.accepted ? 'Switch off' : 'Switch on'} /> }]} />
    <section className="panel"><h2>Wallets and other cards</h2><p className="hint">A wallet makes top-up guides for every accepted route. A card makes a comparison page that shows only our own numbers.</p>
      <Do tier="admin" name="seo_term_set" path={P} set={{ on: true }} submit="Add">
        <select className="input" name="kind" aria-label="Kind"><option value="wallet">Wallet or exchange</option><option value="card">Other card</option></select>
        <input className="input" name="slug" aria-label="Address slug" placeholder="slug-in-lower-case" required pattern="[a-z0-9-]{2,40}" /><input className="input" name="name" aria-label="Name" placeholder="Name as written" required /></Do>
      <ul>{[...s.wallets.map((w) => ({ ...w, k: 'wallet' })), ...s.cards.map((c) => ({ ...c, k: 'card' }))].map((t) => <li key={t.k + t.slug} className="row">{t.name} ({t.k}) <Badge s={t.listed ? 'active' : 'off'} /> <Do tier="admin" name="seo_term_set" path={P} set={{ kind: t.k, slug: t.slug, on: !t.listed }} submit={t.listed ? 'Switch off' : 'Switch on'} /></li>)}</ul></section>
    <section className="panel"><h2>Redirects</h2>
      <Do tier="admin" name="redirect_set" path={P} submit="Save redirect"><input className="input" name="from" aria-label="Old address" placeholder="/old-page" required /><input className="input" name="to" aria-label="New address (empty removes it)" placeholder="/new-page" /></Do>
      <ul>{s.redirects.map((r) => <li key={r.from_path} className="mono">{r.from_path} to {r.to_path} ({r.code})</li>)}</ul></section>
    <section className="panel"><h2>What visitors searched for on the site (30 days)</h2><p className="hint">Words with no result show what the site does not answer yet. Emails and long numbers are never kept.</p>
      {terms.length === 0 ? <p className="empty">No searches yet.</p> : <ul>{terms.map((t) => <li key={t.q}>{t.q}: {t.n} {t.n === 1 ? 'time' : 'times'}{t.hits === 0 ? ', no result' : ''}</li>)}</ul>}</section>
    <SearchConsole gsc={g} saved={q.gsc} />
  </>);
}
