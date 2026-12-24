// The installed site: it opens at /app, which sends each person to the screen of their role.
const body = JSON.stringify({
  id: '/app', name: 'PiggyBank', short_name: 'PiggyBank', description: 'The crypto card you get and manage in Telegram.', start_url: '/app', scope: '/', display: 'standalone', lang: 'en',
  background_color: '#0b0b10', theme_color: '#0b0b10', categories: ['finance'],
  icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }, { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }, { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
  shortcuts: [{ name: 'Top up', url: '/account/topup' }, { name: 'Cards', url: '/account/cards' }]
});
export const GET = () => new Response(body, { headers: { 'content-type': 'application/manifest+json', 'cache-control': 'public, max-age=86400' } });
