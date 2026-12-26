import { NextResponse } from 'next/server';
import { coinHits } from '@/lib/seo-grid/crypto';

// The coin finder's list: names and symbols from the open token lists, at most eight. No database read, no personal data.
export const GET = (req: Request) => {
  return NextResponse.json({ items: coinHits(new URL(req.url).searchParams.get('q')) }, { headers: { 'cache-control': 'public, max-age=3600, s-maxage=86400' } });
};
