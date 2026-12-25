import { NextResponse } from 'next/server';
import { randomToken } from '@/lib/crypto/enc';
import { readJson } from '@/lib/server/body';
import { VID_COOKIE } from '@/server/public';

// The cookie choice. Accept sets one first-party id (13 months); decline sets only the record of the choice.
export async function POST(req: Request) {
  const choice = ((await readJson(req)) as { choice?: string } | null)?.choice === 'yes' ? 'yes' : 'no';
  const res = new NextResponse(null, { status: 204 });
  const base = { path: '/', sameSite: 'lax' as const, secure: process.env.PB_DEV_INSECURE_COOKIE !== '1', maxAge: 34_128_000 };
  res.cookies.set('pb_c', choice, base);
  if (choice === 'yes') { if (!req.headers.get('cookie')?.includes(`${VID_COOKIE}=`)) res.cookies.set(VID_COOKIE, randomToken(16), { ...base, httpOnly: true }); }
  else res.cookies.set(VID_COOKIE, '', { ...base, maxAge: 0 });
  return res;
}
