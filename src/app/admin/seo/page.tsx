import { Badge, Do, Head, Rows, Table, Tiles } from '@/features/portal/ui';
import { SearchConsole, type Gsc } from '@/features/portal/SearchConsole';
import { read } from '@/lib/server/session';
import { longDate } from '@/lib/dates';
import { routeName } from '@/features/card/format';
import Link from 'next/link';

/** One public page that waits for facts, and where they are entered (app._seo_missing). */
interface Miss { key: string; title: string; path: string; note: string; have?: number; need?: number; subject?: string; labels?: string[]; where?: string }
interface Seo {
  coins: Array<{ slug: string; symbol: string; name: string; accepted: boolean }>; pairs: Array<{ coin: string; network: string; accepted: boolean }>;
  wallets: Array<{ slug: string; name: string; kind: string; listed: boolean }>; cards: Array<{ slug: string; name: string; listed: boolean }>;
  facts: Array<{ id: number; subject: string; label: string; value: string; source: string; as_of: string }>; redirects: Array<{ from_path: string; to_path: string; code: number }>;
  missing: Miss[]; pages: Array<{ path: string; facts: number }>; indexable: number; wanted: number; indexnow_waiting: number; offer: { offered: number; day: string | null; error: string | null; done: boolean };
}
const P = '/admin/seo';
export default async function Page({ searchParams }: { searchParams: Promise<{ gsc?: string; subject?: string; label?: string }> }) {
  const [s, g, q, terms] = await Promise.all([read<Seo>('admin', 'seo'), read<Gsc>('admin', 'gsc'), searchParams, read<Array<{ q: string; n: number; hits: number }>>('admin', 'search_terms')]);
  return (<>
    <Head title="SEO and facts" purpose="Which coins, networks, wallets and cards have pages, and the facts on them." more="A page is public and in the sitemap once its terms are on. Enter only numbers the card issuer has confirmed." topics={['seo']} />
    <Tiles items={[{ k: 'Pages in the sitemap', v: s.indexable }, { k: 'Pages with every fact', v: s.pages.filter((p) => p.facts >= s.wanted).length }, { k: 'Facts', v: s.facts.length }, { k: 'Changed pages waiting for Bing', v: s.indexnow_waiting }]} />
    <p className="hint">{s.offer.offered.toLocaleString('en-CA')} coin and place pages told to Bing.</p>
    {s.offer.error && <p role="alert" className="error">Bing did not take the last pages: {s.offer.error}. The site tries again within a day.</p>}
    <section id="missing"><h2>Facts still missing{s.missing.length ? ` (${s.missing.length})` : ''}</h2>
      {s.missing.length === 0 ? <p className="ok-note">Every public page has the facts it needs.</p> : <><p className="hint">Each page waits for facts from the card issuer or from you. Press a fact to fill it in below: enter only what is confirmed, with its source.</p>
        <Table rows={s.missing} rowKey={(m) => m.key} empty="" cols={[
          { label: 'Page', cell: (m) => <><Link href={m.path}>{m.title}</Link></> }, { label: 'What waits', cell: (m) => m.note },
          { label: 'Enter it', cell: (m) => (m.subject ? <span className="tags">{(m.labels ?? []).map((l) => <Link key={l} className="btn btn--sm" href={`${P}?subject=${encodeURIComponent(m.subject!)}&label=${encodeURIComponent(l)}#fact`}>{l}</Link>)}</span> : <Link className="btn btn--sm" href={m.where ?? P}>Open where it is set</Link>) }]} /></>}</section>
    <section className="panel" id="fact"><h2>Add or update a fact</h2>
      <p className="hint">Subject: own (our fee schedule), coin:usdt, pair:usdt/trc20, wallet:name, topup:usdt/trc20/name. Wording about legality, identity checks or guarantees is refused.</p>
      <Do tier="admin" name="seo_fact_set" path={P} submit="Save fact" inline={false}>
        <div className="factform" key={`${q.subject ?? ''}|${q.label ?? ''}`}>{([['subject', 'Subject', 'pair:usdt/trc20', 80, q.subject], ['label', 'Fact', 'Smallest top-up', 80, q.label], ['value', 'Value', '10 USDT', 300, undefined], ['source', 'Source', 'Issuer fee schedule', 200, undefined]] as const).map(([n, l, hint, max, v]) => <div className="field" key={n}>
          <label className="label" htmlFor={`sf-${n}`}>{l}</label><input className="input" id={`sf-${n}`} name={n} placeholder={hint} defaultValue={v} required maxLength={max} /></div>)}
          <div className="field"><label className="label" htmlFor="sf-as">Checked on (empty: today)</label><input className="input" id="sf-as" name="as_of" type="date" /></div></div>
      </Do></section>
    <h2>Facts</h2>
    <Table rows={s.facts} rowKey={(f) => String(f.id)} empty="No facts yet. The fees page says that the schedule is being confirmed." cols={[
      { label: 'Subject', cell: (f) => <span className="mono whole">{f.subject}</span> }, { label: 'Fact', cell: (f) => f.label }, { label: 'Value', cell: (f) => f.value }, { label: 'Source', cell: (f) => `${f.source}, ${longDate(f.as_of)}` },
      { label: 'Action', cell: (f) => <Do tier="admin" name="seo_fact_delete" path={P} set={{ id: f.id }} submit="Remove" confirm="The public pages stop showing this fact at once." /> }]} />
    <h2>Coins</h2>
    <Table rows={s.coins} rowKey={(c) => c.slug} empty="" cols={[{ label: 'Coin', cell: (c) => `${c.symbol} (${c.name})` }, { label: 'Accepted by the card', cell: (c) => <Badge status={c.accepted ? 'active' : 'off'} /> },
      { label: 'Action', cell: (c) => <Do tier="admin" name="seo_term_set" path={P} set={{ kind: 'coin', slug: c.slug, on: !c.accepted }} submit={c.accepted ? 'Switch off' : 'Switch on'} /> }]} />
    <h2 id="routes">Coin and network routes</h2>
    <Table rows={s.pairs} rowKey={(x) => `${x.coin}/${x.network}`} empty="" cols={[{ label: 'Route', cell: (x) => routeName(x.coin, x.network) }, { label: 'Accepted', cell: (x) => <Badge status={x.accepted ? 'active' : 'off'} /> },
      { label: 'Action', cell: (x) => <Do tier="admin" name="seo_term_set" path={P} set={{ kind: 'pair', slug: x.coin, network: x.network, on: !x.accepted }} submit={x.accepted ? 'Switch off' : 'Switch on'} /> }]} />
    <section className="panel" id="cards"><h2>Wallets and other cards</h2><p className="hint">A wallet makes top-up guides for every accepted route. A card makes a comparison page that shows only our own numbers.</p>
      <Do tier="admin" name="seo_term_set" path={P} set={{ on: true }} submit="Add">
        <label className="fl"><span>Kind</span><select className="input" name="kind"><option value="wallet">Wallet or exchange</option><option value="card">Other card</option></select></label>
        <label className="fl"><span>Short name in the link</span><input className="input" name="slug" placeholder="name-in-small-letters" required pattern="[a-z0-9\-]{2,40}" /></label><label className="fl"><span>Name</span><input className="input" name="name" placeholder="Name as written" required /></label></Do>
      <Rows id="seo-terms">{[...s.wallets.map((w) => ({ ...w, k: 'wallet' })), ...s.cards.map((c) => ({ ...c, k: 'card' }))].map((t) => <li key={t.k + t.slug} className="row">{t.name} ({t.k}) <Badge status={t.listed ? 'active' : 'off'} /> <Do tier="admin" name="seo_term_set" path={P} set={{ kind: t.k, slug: t.slug, on: !t.listed }} submit={t.listed ? 'Switch off' : 'Switch on'} /></li>)}</Rows></section>
    <section className="panel"><h2>Redirects</h2>
      <Do tier="admin" name="redirect_set" path={P} submit="Save redirect"><label className="fl"><span>Old address</span><input className="input" name="from" placeholder="/old-page" required /></label><label className="fl"><span>New address (empty removes it)</span><input className="input" name="to" placeholder="/new-page" /></label></Do>
      <Rows id="redirects">{s.redirects.map((r) => <li key={r.from_path} className="mono">{r.from_path} to {r.to_path} ({r.code})</li>)}</Rows></section>
    <section className="panel"><h2>What visitors searched for on the site (30 days)</h2><p className="hint">Words with no result show what the site does not answer yet. Emails and long numbers are never kept.</p>
      {terms.length === 0 ? <p className="empty">No searches yet.</p> : <Rows id="site-searches">{terms.map((t) => <li key={t.q}>{t.q}: {t.n} {t.n === 1 ? 'time' : 'times'}{t.hits === 0 ? ', no result' : ''}</li>)}</Rows>}</section>
    <SearchConsole gsc={g} saved={q.gsc} />
  </>);
}
