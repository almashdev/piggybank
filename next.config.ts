import type { NextConfig } from 'next';
import { SCHEMA_MARKER } from './src/lib/schema-marker';

// A self-contained Node server (.next/standalone) for the app's own container behind Caddy. Every response says
// which schema the build expects; /api/health compares it with the database.
// pdf.js finds these by their path at run time, so no import names them (src/server/pdf-pages.ts)
const PDF = ['./node_modules/pdfjs-dist/legacy/build/pdf.mjs', './node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs', './node_modules/pdfjs-dist/standard_fonts/*', './node_modules/pdfjs-dist/cmaps/*'];
const config: NextConfig = {
  output: 'standalone',
  reactStrictMode: true,
  poweredByHeader: false,
  // the grid's place data (kit world-places) is read from disk at run time, so the build must carry it to these routes (REQ-071)
  outputFileTracingIncludes: Object.fromEntries(['/spend/[coin]/[network]/[...rest]', '/compare/[slug]/[...rest]', '/alternatives/[card]/[...rest]', '/in', '/in/[place]', '/crypto/[coin]/[[...rest]]', '/crypto', '/crypto-list/[letter]', '/search', '/api/search/index', '/api/search/coins', '/api/m/v1/[...path]', '/sitemap.xml', '/sitemaps/[file]'].map((r) => [r, ['./node_modules/@almash/kit/data/world-places/*', './node_modules/@almash/kit/data/crypto-coins/*', ...(r === '/api/m/v1/[...path]' ? PDF : [])]])),
  // the app gets the pages of a PDF to sign as pictures (src/server/pdf-pages.ts): pdf.js reads its worker, fonts and letter maps from
  // disk, and its canvas is a library of the system. Kept out of the bundle, both are in the build as they are
  serverExternalPackages: ['pdfjs-dist', '@napi-rs/canvas'],
  images: { unoptimized: true },
  // the proxy (crawler shield, CSP) buffers a request body up to this size and cuts it off beyond it: a social video is up to the
  // largest cap in settings (64 MB by default) and must arrive whole. The upload route checks the real cap and the signed-in role.
  experimental: { proxyClientMaxBodySize: '72mb' },
  // the one inbox (REQ-080): the addresses of the five old ones, still in to-dos, alerts and emails, open the same conversation there
  async redirects() {
    const to = (source: string, destination: string, view?: string) => ({ source, destination, permanent: false, ...(view ? { has: [{ type: 'query' as const, key: 'view', value: view }] } : {}) });
    return [{ source: '/sitemaps/places.xml', destination: '/sitemaps/places-1.xml', permanent: true }, to('/staff/inbox/:chat(-?\\d{1,20})', '/staff/inbox?show=all&open=telegram%3A:chat'), to('/staff/chat/:id([0-9a-f-]{36})', '/staff/inbox?show=all&open=chat%3A:id'), to('/staff/chat', '/staff/inbox?channel=chat'), to('/staff/unanswered', '/staff/inbox'),
      to('/staff/social', '/staff/inbox?channel=social', 'inbox'), to('/admin/social', '/staff/inbox?channel=social', 'inbox')];
  },
  // the Search Console and Bing verification slot (kit 0.1.7)
  async rewrites() {
    return [
      { source: '/:file(google[0-9a-z]+\\.html)', destination: '/api/site-verification/:file' },
      { source: '/BingSiteAuth.xml', destination: '/api/site-verification/BingSiteAuth.xml' }
    ];
  },
  async headers() {
    return [
      { source: '/:path*', headers: [{ key: 'x-schema', value: SCHEMA_MARKER }] },
      // programmatic pages: a day at the edge, a week stale while revalidating (plain GET, no cookie set)
      ...['spend', 'top-up', 'compare', 'alternatives'].map((p) => ({ source: `/${p}/:path+`, headers: [{ key: 'cache-control', value: 'public, max-age=600, s-maxage=86400, stale-while-revalidate=604800' }] }))
    ];
  }
};
export default config;
