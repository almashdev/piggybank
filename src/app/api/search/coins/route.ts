import { NextResponse } from 'next/server';
import { findCoins } from '@/lib/seo-grid/crypto';

// The coin finder's list: names and symbols from the open token lists, at most eight. No database read, no personal data.
export const GET = (req: Request) => {
  const items = findCoins((new URL(req.url).searchParams.get('q') ?? '').slice(0, 40)).map((c) => ({ name: c.name, symbol: c.symbol, path: `/crypto/${c.slug}` }));
  return NextResponse.json({ items }, { headers: { 'cache-control': 'public, max-age=3600, s-maxage=86400' } });
};
