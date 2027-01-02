import { stop } from '@almash/kit/time';
import { rewriteReasonText } from '@almash/kit/src/seo/gsc-sync.ts';
import { Linking } from 'react-native';
import { siteBase } from '../../session';
import { Button, P, Row } from '../../ui/ui';
import { niceDate } from '../../dates';
import { useGo } from '../staff/kit';
import { networkName } from '../../account';
import { when, type FieldDef } from '../../admin-form';
import { Act, Fold, Form, Page, Section, Status, Tiles, rd } from './kit';

interface Seo {
  /** absent while an older website answers */ missing?: Array<{ key: string; title: string; note: string; subject?: string; labels?: string[]; where?: string }>;
  coins: Array<{ slug: string; symbol: string; name: string; accepted: boolean }>; pairs: Array<{ coin: string; network: string; accepted: boolean }>;
  wallets: Array<{ slug: string; name: string; kind: string; listed: boolean }>; cards: Array<{ slug: string; name: string; listed: boolean }>;
  facts: Array<{ id: number; subject: string; label: string; value: string; source: string; as_of: string }>; redirects: Array<{ from_path: string; to_path: string; code: number }>;
  pages: Array<{ path: string; facts: number }>; indexable: number; /** absent while an older website answers */ wanted?: number; indexnow_waiting: number; /** absent while an older website answers */ offer?: { offered: number; error: string | null };
}
interface Gsc { link: { status: string; account_email: string | null; property: string | null; last_sync_at: string | null; last_error: string | null; window_start: string | null; window_end: string | null; clicks: number; impressions: number; ctr: number | null; position: number | null; sitemap_at?: string | null }; vault: boolean;
  pages: Array<{ path: string; clicks: number; impressions: number; ctr: number | null; position: number | null }>; queries: Array<{ query: string; page: string; clicks: number; impressions: number; position: number | null }>;
  coverage: Record<string, number>; not_indexed: Array<{ path: string; state: string; inspected_at: string }>;
  /** absent while an older website answers */ rewrite?: Array<{ path: string; reason: string; impressions: number; queries: Array<{ query: string }> }> }
const BUCKET: Record<string, string> = { indexed: 'Indexed', crawled: 'Crawled, not indexed', discovered: 'Found, not crawled', unknown: 'Unknown to Google', other: 'Other' };
const pct = (n: number | null) => (n === null ? '' : `${(n * 100).toFixed(1)}%`);
const pos = (n: number | null) => (n === null ? '' : Number(n).toFixed(1));
const factOf = (subject = '', label = ''): FieldDef[] => [{ key: 'subject', label: 'Subject', required: true, init: subject, hint: 'own (our fee schedule), coin:usdt, pair:usdt/trc20, wallet:name, topup:usdt/trc20/name' }, { key: 'label', label: 'Fact', required: true, init: label, hint: 'For example: Smallest top-up' }, { key: 'value', label: 'Value', required: true, hint: 'For example: 10 USDT' },
  { key: 'source', label: 'Source', required: true, hint: 'For example: Issuer fee schedule' }, { key: 'as_of', label: 'Checked on (empty: today)', kind: 'date' }];
const wallet: FieldDef[] = [{ key: 'kind', label: 'Kind', kind: 'select', options: [['wallet', 'Wallet or exchange'], ['card', 'Other card']], init: 'wallet' }, { key: 'slug', label: 'Short name in the link, in lower case', required: true }, { key: 'name', label: 'Name as written', required: true }];
const redirect: FieldDef[] = [{ key: 'from', label: 'Old address, like /old-page', required: true }, { key: 'to', label: 'New address (empty removes it)' }];
export function AdminSeo({ subject, label }: { subject?: string; label?: string }) {
  const go = useGo();
  return <Page load={async () => { const [s, g, t] = await Promise.all([rd<Seo>('seo'), rd<Gsc>('gsc'), rd<Array<{ q: string; n: number; hits: number }>>('search_terms')]); if (!s.ok) return s; if (!g.ok) return g; if (!t.ok) return t; return { ok: true as const, data: { s: s.data, g: g.data, t: t.data } }; }}
    empty={{ title: 'Nothing yet' }}
    create={{ title: 'Add or update a fact', render: (close) => <Form fields={factOf()} name="seo_fact_set" submit="Save fact" onDone={close} /> }}
    blocks={({ s, g, t }, reload) => [
      { id: 'intro', node: <Section title="SEO and facts" hint="Which coins, networks, wallets and cards have pages, and the facts shown on them. A page is public and in the sitemap once its terms are on. Enter only numbers the card issuer has confirmed. Wording about legality, identity checks or guarantees is refused." /> },
      { id: 'tiles', node: <Tiles items={[{ k: 'Pages in the sitemap', v: s.indexable }, { k: 'Pages with every fact', v: s.pages.filter((p) => p.facts >= (s.wanted ?? 8)).length }, { k: 'Facts', v: s.facts.length }, ...(s.offer ? [{ k: 'Coin and place pages told to Bing', v: s.offer.offered.toLocaleString('en-CA') }] : []), { k: 'Changed pages waiting for Bing', v: s.indexnow_waiting }]} /> },
      ...(s.offer?.error ? [{ id: 'offer-error', node: <P>{`Bing did not take the last pages: ${s.offer.error}. The site tries again within a day.`}</P> }] : []),
      ...(subject ? [{ id: 'asked', node: <Section title="Add or update a fact"><Form fields={factOf(subject, label)} name="seo_fact_set" submit="Save fact" onDone={reload} /></Section> }] : []),
      ...((s.missing ?? []).length ? [{ id: 'miss-h', node: <Section title={`Facts still missing (${s.missing!.length})`} hint="Each page waits for facts from the card issuer or from you. Press a fact to fill it in: enter only what is confirmed, with its source." /> }] : s.missing ? [{ id: 'miss-none', node: <Section title="Facts still missing" hint="Every public page has the facts it needs." /> }] : []),
      ...(s.missing ?? []).map((m) => ({ id: `m-${m.key}`, find: `${m.title} ${m.subject ?? ''}`, node: <Section title={m.title} hint={m.note}>
        {m.subject ? (m.labels ?? []).map((l) => <Fold key={l} title={l}>{(close) => <Form fields={factOf(m.subject, l)} name="seo_fact_set" submit="Save fact" onDone={() => { close(); void reload(); }} />}</Fold>)
          : m.where && !m.where.startsWith('/admin/seo') ? <Button title="Open where it is set" kind="quiet" onPress={() => go(m.where)} /> : <P quiet>Switch them on lower on this page.</P>}</Section> })),
      { id: 'facts-h', node: <Section title="Facts" hint={s.facts.length ? undefined : 'No facts yet. The fees page says that the schedule is being confirmed.'} /> },
      ...s.facts.map((f) => ({ id: `f-${f.id}`, find: `${f.subject} ${f.label} ${f.value}`, node: <Section title={`${f.label}: ${f.value}`} hint={`${f.subject}. ${f.source}, ${niceDate(f.as_of)}`}><Act title="Remove" name="seo_fact_delete" p={{ id: f.id }} confirm="The public pages stop showing this fact at once." onDone={reload} /></Section> })),
      { id: 'coins-h', node: <Section title="Coins" hint="Which coins the card accepts." /> },
      ...s.coins.map((c) => ({ id: `c-${c.slug}`, find: `${c.symbol} ${c.name}`, node: <Section title={`${c.symbol} (${c.name})`}><Status s={c.accepted ? 'active' : 'off'} /><Act title={c.accepted ? 'Switch off' : 'Switch on'} name="seo_term_set" p={{ kind: 'coin', slug: c.slug, on: !c.accepted }} onDone={reload} /></Section> })),
      { id: 'pairs-h', node: <Section title="Coin and network routes" /> },
      ...s.pairs.map((x) => ({ id: `p-${x.coin}/${x.network}`, find: `${x.coin} ${x.network}`, node: <Section title={`${x.coin.toUpperCase()} on ${networkName(x.network)}`}><Status s={x.accepted ? 'active' : 'off'} /><Act title={x.accepted ? 'Switch off' : 'Switch on'} name="seo_term_set" p={{ kind: 'pair', slug: x.coin, network: x.network, on: !x.accepted }} onDone={reload} /></Section> })),
      { id: 'wallet-new', node: <Section title="Wallets and other cards" hint="A wallet makes top-up guides for every accepted route. A card makes a comparison page that shows only our own numbers."><Form fields={wallet} name="seo_term_set" set={{ on: true }} submit="Add" onDone={reload} /></Section> },
      ...[...s.wallets.map((w) => ({ ...w, k: 'wallet' })), ...s.cards.map((c) => ({ ...c, k: 'card' }))].map((w) => ({ id: `w-${w.k}-${w.slug}`, find: w.name, node: <Section title={`${w.name} (${w.k})`}><Status s={w.listed ? 'active' : 'off'} /><Act title={w.listed ? 'Switch off' : 'Switch on'} name="seo_term_set" p={{ kind: w.k, slug: w.slug, on: !w.listed }} onDone={reload} /></Section> })),
      { id: 'redirect-new', node: <Section title="Redirects"><Form fields={redirect} name="redirect_set" submit="Save redirect" onDone={reload} /></Section> },
      ...s.redirects.map((r) => ({ id: `r-${r.from_path}`, find: `${r.from_path} ${r.to_path}`, node: <Row title={`${r.from_path} to ${r.to_path}`} trailing={String(r.code)} /> })),
      { id: 'terms-h', node: <Section title="What visitors searched for on the site (30 days)" hint="Words with no result show what the site does not answer yet. Emails and long numbers are never kept." /> },
      ...(t.length === 0 ? [{ id: 'noterms', node: <Row title="No searches yet." /> }] : t.map((x) => ({ id: `t-${x.q}`, find: x.q, node: <Row title={x.q} detail={x.hits === 0 ? 'No result' : undefined} trailing={`${x.n} ${x.n === 1 ? 'time' : 'times'}`} /> }))),
      { id: 'gsc', node: (
        <Section title="Google Search Console" hint={g.link.status === 'connected' ? undefined : g.link.status === 'error' ? 'Google no longer accepts the connection. Connect again from the website once, as an Admin: the sign-in with Google opens in a browser and cannot finish inside the app.' : 'Not connected yet. Connecting is a one-time Google sign-in done on the website, as an Admin. After that the site reads clicks, searches and index coverage once a day and sends the sitemap, and the figures show here.'}>
          {g.link.status === 'connected' ? <>
            <Status s="active" />
            <Row title={g.link.property ?? 'Property not picked yet'} detail={`As ${g.link.account_email ?? 'a Google account'}. ${g.link.clicks.toLocaleString('en-CA')} clicks, ${g.link.impressions.toLocaleString('en-CA')} shown, click rate ${pct(g.link.ctr) || '0%'}, average position ${pos(g.link.position) || 'none'}.${g.link.last_sync_at ? ` Last read ${when(g.link.last_sync_at)}, for ${g.link.window_start} to ${g.link.window_end}.` : ' Not read yet: the first read happens within an hour.'}${g.link.sitemap_at ? ` Sitemap sent ${stop(when(g.link.sitemap_at))}` : ''}`} />
            {g.link.last_error ? <Row title={g.link.last_error} /> : null}
            <Act title="Disconnect Google" name="gsc_disconnect" done="Google is disconnected." confirm="Disconnect Google Search Console?" onDone={reload} /></> : <>{g.link.last_error ? <Row title={g.link.last_error} /> : null}<Button title="Connect on the website" kind="quiet" onPress={() => Linking.openURL(`${siteBase}/admin/seo`)} /></>}
        </Section>) },
      ...(g.link.status === 'connected' ? [
        { id: 'cov', node: <Section title="Index coverage">{Object.keys(g.coverage).length === 0 ? <Row title="No page inspected yet. A few pages are inspected each day." /> : <Row title={Object.entries(g.coverage).map(([b, n]) => `${n} ${BUCKET[b] ?? b}`).join(', ')} />}</Section> },
        ...g.not_indexed.map((p) => ({ id: `ni-${p.path}`, find: p.path, node: <Row title={p.path} detail={`Google says: ${p.state}. Checked ${when(p.inspected_at)}`} /> })),
        { id: 'gp-h', node: <Section title="Top pages" hint={g.pages.length ? undefined : 'No figures yet.'} /> },
        ...g.pages.map((p) => ({ id: `gp-${p.path}`, find: p.path, node: <Row title={p.path} detail={`${p.clicks} clicks, ${p.impressions} shown, click rate ${pct(p.ctr)}, position ${pos(p.position)}`} /> })),
        { id: 'gq-h', node: <Section title="Top searches" hint={g.queries.length ? undefined : 'No figures yet.'} /> },
        ...g.queries.map((q) => ({ id: `gq-${q.page}|${q.query}`, find: `${q.query} ${q.page}`, node: <Row title={q.query} detail={`${q.page}: ${q.clicks} clicks, ${q.impressions} shown, position ${pos(q.position)}`} /> })),
        { id: 'gr-h', node: <Section title="Pages worth writing again" hint={g.rewrite?.length ? undefined : 'None now. Pages at place 8 to 20, or often shown and rarely clicked, come here.'} /> },
        ...(g.rewrite ?? []).map((p) => ({ id: `gr-${p.path}`, find: p.path, node: <Row title={p.path} detail={`${rewriteReasonText(p.reason)}. ${p.impressions} shown. Searches: ${p.queries.map((x) => x.query).join(', ')}`} /> }))] : [])]} />;
}
