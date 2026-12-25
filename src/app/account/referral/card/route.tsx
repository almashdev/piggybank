import { ImageResponse } from 'next/og';
import QRCode from 'qrcode-generator';
import { botLink } from '@/integrations/telegram';
import { getHolder, hGet } from '@/server/account';
import { publicSettings } from '@/server/public';

// The picture a cardholder shares to invite a friend: their code, and a QR of their own link. Nothing else about them.
export const dynamic = 'force-dynamic';
export async function GET() {
  const h = await getHolder();
  if (!h?.terms_ok) return new Response('Sign in first.', { status: 401, headers: { 'cache-control': 'no-store' } });
  const [d, s] = await Promise.all([hGet<{ code: string }>(h, 'refer'), publicSettings()]);
  let qr = '';
  if (s.telegram_bot) { const q = QRCode(0, 'M'); q.addData(botLink(s.telegram_bot, `ref_${d.code}`)); q.make(); const n = q.getModuleCount();
    let path = ''; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) path += `M${c} ${r}h1v1h-1z`;
    qr = `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 ${n + 4} ${n + 4}" width="300" height="300"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${path}" fill="#0b0b10"/></svg>`).toString('base64')}`; }
  return new ImageResponse((
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 72, background: '#0b0b10', color: '#f4f3f7', fontFamily: 'sans-serif' }}>
      {/* adaptive-allow: a picture to share, drawn at 1080 wide */}
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: 936, height: 500, borderRadius: 48, padding: 52, background: 'linear-gradient(135deg, #ff4fa3, #a3165f)' }}>
        <div style={{ display: 'flex', fontSize: 52, fontWeight: 700 }}>PiggyBank</div>
        <div style={{ display: 'flex', flexDirection: 'column' }}><div style={{ display: 'flex', fontSize: 34 }}>My invite code</div><div style={{ display: 'flex', fontSize: 92, fontWeight: 700, letterSpacing: 6 }}>{d.code}</div></div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        {/* adaptive-allow: a picture to share, drawn at 1080 wide */}
        <div style={{ display: 'flex', flexDirection: 'column', width: 560 }}><div style={{ display: 'flex', fontSize: 60, fontWeight: 700, lineHeight: 1.15 }}>A crypto card you run in Telegram</div><div style={{ display: 'flex', fontSize: 34, marginTop: 20, color: '#b6b3c2' }}>piggybank.cards</div></div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {qr ? <img src={qr} width={300} height={300} style={{ borderRadius: 24 }} alt="" /> : null}
      </div>
    </div>), { width: 1080, height: 1080, headers: { 'cache-control': 'private, no-store' } });
}
