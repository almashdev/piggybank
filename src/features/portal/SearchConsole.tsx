import { stop } from '@almash/kit/time';
import { rewriteReasonText } from '@almash/kit/seo';
import { gscConfig } from '@/integrations/search';
import { Badge, Do, Table, when } from './ui';

export interface Gsc {
  link: { status: string; account_email: string | null; property: string | null; last_sync_at: string | null; last_error: string | null; window_start: string | null; window_end: string | null
    clicks: number; impressions: number; ctr: number | null; position: number | null; sitemap_at: string | null; inspected_last: number }
  vault: boolean
  pages: Array<{ path: string; clicks: number; impressions: number; ctr: number | null; position: number | null }>
  queries: Array<{ query: string; page: string; clicks: number; impressions: number; position: number | null }>
  coverage: Record<string, number>; not_indexed: Array<{ path: string; state: string; inspected_at: string }>
  rewrite: Array<{ path: string; reason: string; impressions: number; position: number | null; queries: Array<{ query: string }> }>
}
const pct = (n: number | null) => (n === null ? '' : `${(n * 100).toFixed(1)}%`);
const pos = (n: number | null) => (n === null ? '' : Number(n).toFixed(1));
const BUCKET: Record<string, string> = { indexed: 'Indexed', crawled: 'Crawled, not indexed', discovered: 'Found, not crawled', unknown: 'Unknown to Google', other: 'Other' };

// Search Console for the Admin: figures read once a day by the site itself, index coverage and the pages worth writing again.
export function SearchConsole({ gsc, saved }: { gsc: Gsc; saved?: string }) {
  const connected = gsc.link.status === 'connected';
  const keys = !!gscConfig().keys;
  return (
    <>
      {saved === 'ok' && <p role="status" className="hint">Google Search Console is connected. The first figures arrive within a day.</p>}
      {saved && saved !== 'ok' && <p role="alert" className="error">{saved === 'scope' ? 'Google did not get permission to read Search Console. Connect again and leave the Search Console box ticked.' : saved === 'vault' ? 'The token could not be stored. The database vault is not available.' : 'Google did not finish the connection. Try again.'}</p>}
      <section className="panel"><h2>Google Search Console</h2>
        {connected ? (
          <>
            <p><Badge status="active" /> {gsc.link.property ?? 'Property not picked yet'}, as {gsc.link.account_email ?? 'a Google account'}.</p>
            <p className="hint">{gsc.link.clicks.toLocaleString('en-CA')} clicks, {gsc.link.impressions.toLocaleString('en-CA')} shown, click rate {pct(gsc.link.ctr) || '0%'}, average position {pos(gsc.link.position) || 'none'}.
              {gsc.link.last_sync_at ? ` Last read ${when(gsc.link.last_sync_at)}, for ${gsc.link.window_start} to ${gsc.link.window_end}.` : ' Not read yet: the first read happens within an hour.'}{gsc.link.sitemap_at ? ` Sitemap sent ${stop(when(gsc.link.sitemap_at))}` : ''}</p>
            {gsc.link.last_error && <p className="error">{gsc.link.last_error}</p>}
            <Do tier="admin" name="gsc_disconnect" path="/admin/seo" submit="Disconnect Google" done="Google is disconnected." />
          </>
        ) : (
          <>
            <p className="hint">{gsc.link.status === 'error' ? 'Google no longer accepts the connection. Connect again.' : 'Not connected yet. Once connected, the site reads clicks, searches and index coverage once a day and sends the sitemap.'}</p>
            {gsc.link.last_error && <p className="error">{gsc.link.last_error}</p>}
            {keys && gsc.vault && <form action="/admin/seo/connect" method="post"><button className="btn" type="submit">Connect Google Search Console</button></form>}
            {!keys && <p className="hint">Owner step: add the Google client id and secret to the server. The Connect button appears here after that.</p>}
            {keys && !gsc.vault && <p className="hint">The database vault is not available here, so the token cannot be stored. It is available on the production server.</p>}
          </>)}
      </section>
      {connected && (
        <>
          <section className="panel"><h2>Index coverage</h2>
            {Object.keys(gsc.coverage).length === 0 ? <p className="empty">No page inspected yet. A few pages are inspected each day.</p> : <p>{Object.entries(gsc.coverage).map(([b, n]) => `${n} ${BUCKET[b] ?? b}`).join(', ')}.</p>}
            {gsc.not_indexed.length > 0 && <Table rows={gsc.not_indexed} rowKey={(p) => p.path} empty="" cols={[{ label: 'Page', cell: (p) => p.path }, { label: 'Google says', cell: (p) => p.state }, { label: 'Checked', cell: (p) => when(p.inspected_at) }]} />}
          </section>
          <section className="panel"><h2>Top pages</h2><Table rows={gsc.pages} rowKey={(p) => p.path} empty="No figures yet." cols={[{ label: 'Page', cell: (p) => p.path }, { label: 'Clicks', cell: (p) => p.clicks }, { label: 'Shown', cell: (p) => p.impressions }, { label: 'Click rate', cell: (p) => pct(p.ctr) }, { label: 'Position', cell: (p) => pos(p.position) }]} /></section>
          <section className="panel"><h2>Top searches</h2><Table rows={gsc.queries} rowKey={(p) => `${p.page}|${p.query}`} empty="No figures yet." cols={[{ label: 'Search', cell: (p) => p.query }, { label: 'Page', cell: (p) => p.page }, { label: 'Clicks', cell: (p) => p.clicks }, { label: 'Shown', cell: (p) => p.impressions }, { label: 'Position', cell: (p) => pos(p.position) }]} /></section>
          <section className="panel"><h2>Pages worth writing again</h2><Table rows={gsc.rewrite} rowKey={(p) => p.path} empty="None now. Pages at place 8 to 20, or often shown and rarely clicked, come here." cols={[{ label: 'Page', cell: (p) => p.path }, { label: 'Why', cell: (p) => rewriteReasonText(p.reason) }, { label: 'Shown', cell: (p) => p.impressions }, { label: 'Searches', cell: (p) => p.queries.map((x) => x.query).join(', ') }]} /></section>
        </>)}
    </>
  );
}
