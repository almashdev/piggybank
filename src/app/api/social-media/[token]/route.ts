import { verifyMediaToken } from '@/integrations/social/media';
import { fileStore } from '@/server/files';
import { mediaSecret } from '@/server/social-media';

// A post's image or video for the platform that pulls it (Instagram, TikTok, Facebook) or the X adapter. The token in the link
// is the permission: it names one file and expires within the hour. A wrong, changed or old link is a plain 404, so nothing
// tells a stranger whether a file exists. Ranges are served because some platforms ask for the video in parts.
export const dynamic = 'force-dynamic';
const NO = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' };
const gone = () => new Response('Not found.', { status: 404, headers: NO });
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let key: string | null = null;
  try { key = verifyMediaToken(mediaSecret(), token); } catch { /* no secret: fail closed */ }
  if (!key) return gone();
  const f = await fileStore().get(key);
  if (!f) return gone();
  const total = f.body.length, h = { ...NO, 'content-type': f.contentType, 'x-content-type-options': 'nosniff', 'accept-ranges': 'bytes', 'content-security-policy': "default-src 'none'; sandbox" };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '');
  if (m && (m[1] || m[2])) {
    const start = m[1] ? Number(m[1]) : Math.max(total - Number(m[2]), 0), end = m[1] && m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
    if (start > end || start >= total) return new Response(null, { status: 416, headers: { ...NO, 'content-range': `bytes */${total}` } });
    return new Response(Buffer.from(f.body.subarray(start, end + 1)), { status: 206, headers: { ...h, 'content-range': `bytes ${start}-${end}/${total}`, 'content-length': String(end - start + 1) } });
  }
  return new Response(Buffer.from(f.body), { headers: { ...h, 'content-length': String(total) } });
}
