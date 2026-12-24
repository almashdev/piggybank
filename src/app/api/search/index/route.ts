import { NextResponse } from 'next/server';
import { dialogItems } from '@/features/search/dialog-items';
import { searchList } from '@/server/search-list';

// The header search dialog's list, the same one the /search page matches. No cookies, no personal data, cached for a minute.
export const dynamic = 'force-dynamic';
export async function GET() {
  return NextResponse.json({ items: dialogItems(await searchList()) }, { headers: { 'cache-control': 'public, max-age=60, s-maxage=60' } });
}
