import { androidAssetLinks } from '@/lib/native/shell';

// Android app links: served only once the signing certificate fingerprint is set (ANDROID_CERT_SHA256); 404 until then.
export const dynamic = 'force-dynamic';
export function GET() {
  const a = androidAssetLinks(process.env.ANDROID_CERT_SHA256);
  return a ? Response.json(a, { headers: { 'cache-control': 'public, max-age=3600' } }) : new Response('not set', { status: 404 });
}
