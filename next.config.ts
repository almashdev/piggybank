import type { NextConfig } from 'next';
import { SCHEMA_MARKER } from './src/lib/schema-marker';

// A self-contained Node server (.next/standalone) for the app's own container behind Caddy. Every response says
// which schema the build expects; /api/health compares it with the database.
const config: NextConfig = {
  output: 'standalone',
  reactStrictMode: true,
  poweredByHeader: false,
  images: { unoptimized: true },
  async headers() {
    return [
      { source: '/:path*', headers: [{ key: 'x-almash-schema', value: SCHEMA_MARKER }] },
      // programmatic pages: a day at the edge, a week stale while revalidating (plain GET, no cookie set)
      ...['spend', 'top-up', 'compare', 'alternatives'].map((p) => ({ source: `/${p}/:path+`, headers: [{ key: 'cache-control', value: 'public, max-age=600, s-maxage=86400, stale-while-revalidate=604800' }] }))
    ];
  }
};
export default config;
